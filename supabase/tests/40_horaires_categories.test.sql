-- Tests : horaires d'ouverture des catégories (R6.7).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(21);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'binta@test.local', '{"prenom":"Binta"}');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
-- Douala : UTC+1 toute l'année.
select * from public.creer_restaurant('Chez Awa', 'Douala', 'CM', 'XAF', 'Africa/Douala');
reset role;
set local request.jwt.claims = '{}';

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants;
insert into ids select c, gen_random_uuid() from unnest(array['etudiant', 'plats', 'menu', 'yassa']) c;
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant select on ids to anon, authenticated;
grant execute on function pg_temp.id(text) to anon, authenticated;

insert into public.categories (id, restaurant_id, nom) values
  (pg_temp.id('etudiant'), pg_temp.id('awa'), 'Menu étudiant'), (pg_temp.id('plats'), pg_temp.id('awa'), 'Plats du soir');
insert into public.produits (id, restaurant_id, categorie_id, nom, prix, visible_marketplace) values
  (pg_temp.id('menu'), pg_temp.id('awa'), pg_temp.id('etudiant'), 'Menu', 1500, true),
  (pg_temp.id('yassa'), pg_temp.id('awa'), pg_temp.id('plats'), 'Yassa', 3000, true);
update public.restaurants set presence_marketplace = 'commande' where id = pg_temp.id('awa');
update public.modes_commande set actif = true where restaurant_id = pg_temp.id('awa') and mode = 'sur_place';

create function pg_temp.fermee(instant timestamptz) returns boolean language sql stable
  as $$ select pg_temp.id('etudiant') in (select prive.categories_fermees(pg_temp.id('awa'), instant)) $$;

select is(prive.changement_carte_dans(pg_temp.id('awa')), null, 'Sans créneau, la carte ne change pas toute seule');
select ok(not pg_temp.fermee('2026-12-07 03:00+00'), 'Sans créneau, une catégorie est toujours ouverte');

-- Du lundi au samedi de 12:00 à 14:00.
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select lives_ok(format($$ select public.definir_horaires_categorie(%L, '[{"jours":[6,1,2,3,4,5,1],"debut":"12:00","fin":"14:00"}]') $$,
  pg_temp.id('etudiant')), 'Le propriétaire règle les horaires');
reset role;

-- Lundi 7 décembre 2026, heure de Douala = UTC + 1.
select ok(pg_temp.fermee('2026-12-07 10:59+00'), 'Fermée à 11:59');
select ok(not pg_temp.fermee('2026-12-07 11:00+00'), 'Ouverte à 12:00');
select ok(not pg_temp.fermee('2026-12-07 12:59+00'), 'Encore ouverte à 13:59');
select ok(pg_temp.fermee('2026-12-07 13:00+00'), 'Fermée à 14:00');
select ok(pg_temp.fermee('2026-12-13 11:30+00'), 'Fermée le dimanche');
select is(prive.changement_carte_dans(pg_temp.id('awa'), '2026-12-07 10:00+00'), 3600, 'Prochain changement : ouverture');
select is(prive.changement_carte_dans(pg_temp.id('awa'), '2026-12-07 11:00+00'), 7200, 'Prochain changement : fermeture');
select is(prive.changement_carte_dans(pg_temp.id('awa'), '2026-12-12 13:00+00'), 46 * 3600,
  'Du samedi 14:00 au lundi 12:00');
select is((select motif from prive.elements_indisponibles(pg_temp.id('awa'), '2026-12-07 14:00+00')
  where cible_id = pg_temp.id('menu')), 'Catégorie fermée à cette heure', 'Ses produits ne se vendent plus');
select is((select count(*)::int from prive.elements_indisponibles(pg_temp.id('awa'), '2026-12-07 14:00+00')
  where cible_id = pg_temp.id('yassa')), 0, 'Les autres catégories ne changent pas');

-- Une plage propre au produit n'ouvre pas une catégorie fermée.
insert into public.disponibilites_produits (restaurant_id, produit_id, jours_semaine, heure_debut, heure_fin)
values (pg_temp.id('awa'), pg_temp.id('menu'), array[1], '08:00', '13:00');
select is((select count(*)::int from prive.elements_indisponibles(pg_temp.id('awa'), '2026-12-07 08:00+00')
  where cible_id = pg_temp.id('menu')), 1, 'Produit dans sa plage mais catégorie fermée : pas de vente');
select is((select count(*)::int from prive.elements_indisponibles(pg_temp.id('awa'), '2026-12-07 11:30+00')
  where cible_id = pg_temp.id('menu')), 0, 'Les deux ouverts : en vente');

-- Fermée à coup sûr maintenant : ouverte seulement après-demain.
set local role authenticated;
select public.definir_horaires_categorie(pg_temp.id('etudiant'), jsonb_build_array(jsonb_build_object(
  'jours', jsonb_build_array(extract(isodow from (now() at time zone 'Africa/Douala') + interval '2 days')::integer),
  'debut', '00:00', 'fin', '24:00')));
select is(public.etat_carte(pg_temp.id('awa')) -> 'categories_fermees', jsonb_build_array(pg_temp.id('etudiant')),
  'La caisse connaît les catégories fermées');
reset role;
set local request.jwt.claims = '{}';
set local role anon;
select is(jsonb_path_query_array(public.vitrine_restaurant('chez-awa'), '$.categories[*] ? (@.fermee == true).nom'),
  '["Menu étudiant"]'::jsonb, 'La vitrine garde la catégorie, marquée fermée');
select throws_ok(format('select public.etat_carte(%L)', pg_temp.id('awa')), '42501', null, 'Un visiteur ne lit pas l''état de caisse');
reset role;

-- Droits.
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000002"}';
select throws_ok(format($$ select public.definir_horaires_categorie(%L, '[]') $$, pg_temp.id('etudiant')),
  'P0002', 'Catégorie introuvable', 'Une autre personne ne change pas les horaires');
select is(public.etat_carte(pg_temp.id('awa')), null, 'Ni ne lit l''état de la carte');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select public.definir_horaires_categorie(pg_temp.id('etudiant'), '[]');
select is(public.etat_carte(pg_temp.id('awa')) -> 'categories_fermees', '[]'::jsonb, 'Sans créneau, elle rouvre');
reset role;

select * from finish();
rollback;

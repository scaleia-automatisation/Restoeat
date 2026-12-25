-- Tests des quartiers de livraison : liste par ville, prix par quartier, commandes (R17.21).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(33);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'binta@test.local', '{"prenom":"Binta"}');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select * from public.creer_restaurant('Chez Binta', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select replace(slug, 'chez-', ''), id from public.restaurants;
insert into ids values ('thieb', gen_random_uuid());
insert into ids select 'plateau', id from public.quartiers where ville_code = 'sn-dakar' and nom = 'Plateau';
insert into ids select 'medina', id from public.quartiers where ville_code = 'sn-dakar' and nom = 'Médina';
insert into ids select 'yoff', id from public.quartiers where ville_code = 'sn-dakar' and nom = 'Yoff';
insert into ids select 'cocody', id from public.quartiers where ville_code = 'ci-abidjan' and nom = 'Cocody';
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant select on ids to anon, authenticated;
grant execute on function pg_temp.id(text) to anon, authenticated;

insert into public.produits (id, restaurant_id, nom, prix) values
  (pg_temp.id('thieb'), pg_temp.id('awa'), 'Thiéboudienne', 3500);
update public.restaurants set presence_marketplace = 'commande' where id = pg_temp.id('awa');
update public.modes_commande set actif = true, frais_livraison = 1000, zone_livraison = 'Plateau et Médina'
where restaurant_id = pg_temp.id('awa') and mode = 'livraison';
insert into public.horaires_restaurants (restaurant_id, mode, jour_semaine, heure_ouverture, heure_fermeture)
select pg_temp.id('awa'), 'livraison', j, '00:00', '23:59' from generate_series(1, 7) j;

create function pg_temp.panier(cle text, quartier text default null, extra jsonb default '{}')
  returns jsonb language sql stable as $$
  select jsonb_build_object('cle', cle, 'mode', 'livraison',
    'livraison', jsonb_strip_nulls(jsonb_build_object('adresse', '12 rue Carnot', 'quartier_id', quartier)),
    'client', jsonb_build_object('prenom', 'Moussa', 'telephone', '77 123 45 67'),
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', pg_temp.id('thieb'), 'quantite', 1))) || extra
$$;
grant execute on function pg_temp.panier(text, text, jsonb) to anon, authenticated;
create function pg_temp.livraison_vitrine() returns jsonb language sql stable as $$
  select m from jsonb_array_elements(public.vitrine_restaurant('chez-awa') -> 'modes') m where m ->> 'mode' = 'livraison'
$$;
grant execute on function pg_temp.livraison_vitrine() to anon;

-- Liste commune
select ok((select min(n) from (select count(*) n from public.quartiers group by ville_code) x) >= 5,
  'Chaque ville de la liste a au moins cinq quartiers');
select is((select count(*)::int from unnest(array['sn-dakar', 'sn-thies', 'sn-saint-louis', 'sn-mbour', 'ci-abidjan',
    'ml-bamako', 'bf-ouagadougou', 'tg-lome', 'bj-cotonou', 'ne-niamey', 'cm-douala', 'cm-yaounde', 'ga-libreville',
    'cg-brazzaville']) v
  where not exists (select 1 from public.quartiers q where q.ville_code = v)), 0, 'Les grandes villes ont leurs quartiers');

-- Aucun quartier coché : comme avant
set local role anon;
select throws_ok('select * from public.quartiers', '42501', null, 'Un visiteur ne lit pas la table des quartiers');
select is(pg_temp.livraison_vitrine() -> 'quartiers', '[]'::jsonb, 'Aucun quartier coché : liste vide');
select is(pg_temp.livraison_vitrine() ->> 'zone_livraison', 'Plateau et Médina', 'L''ancien texte reste affiché');
select lives_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('quartier-01')) $$,
  'Sans quartier coché, la commande passe comme avant');
reset role;
select is((select adresse_livraison || ' ' || frais_livraison || ' ' || total from public.commandes),
  '12 rue Carnot 1000 4500', 'Frais uniques et adresse seule');

-- Réglage par le restaurant
set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select throws_ok($$ select public.definir_quartiers_livraison(pg_temp.id('awa'), '[]') $$, '42501', 'Accès refusé',
  'Un autre restaurant ne règle pas les quartiers d''Awa');
select is((select count(*)::int from public.quartiers_restaurant(pg_temp.id('awa'))), 0,
  'Ni ne lit ses prix');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select throws_ok($$ select public.definir_quartiers_livraison(pg_temp.id('awa'),
    jsonb_build_array(jsonb_build_object('id', pg_temp.id('cocody'), 'prix', 500))) $$,
  '22023', 'Quartier inconnu', 'Un quartier d''une autre ville est refusé');
select throws_ok($$ select public.definir_quartiers_livraison(pg_temp.id('awa'),
    jsonb_build_array(jsonb_build_object('id', pg_temp.id('plateau'), 'prix', -1))) $$,
  '22023', 'Prix de livraison invalide', 'Un prix négatif est refusé');
select throws_ok($$ select public.definir_quartiers_livraison(pg_temp.id('awa'),
    jsonb_build_array(jsonb_build_object('id', pg_temp.id('plateau')))) $$,
  '22023', 'Prix de livraison invalide', 'Le prix est obligatoire');
select lives_ok($$ select public.definir_quartiers_livraison(pg_temp.id('awa'), jsonb_build_array(
    jsonb_build_object('id', pg_temp.id('plateau'), 'prix', 500),
    jsonb_build_object('id', pg_temp.id('medina'), 'prix', 0),
    jsonb_build_object('nom', '  Cité   Test ', 'prix', 1500),
    jsonb_build_object('nom', 'yoff', 'prix', 2000))) $$, 'Awa coche ses quartiers et en ajoute un');
select results_eq($$ select nom collate "C", propre, prix from public.quartiers_restaurant(pg_temp.id('awa'))
    where prix is not null order by prix $$,
  $$ values ('Médina' collate "C", false, 0), ('Plateau', false, 500), ('Cité Test', true, 1500), ('Yoff', false, 2000) $$,
  'Prix par quartier ; « yoff » retrouve le quartier de la liste');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select is((select count(*)::int from public.quartiers_restaurant(pg_temp.id('binta')) where propre or prix is not null), 0,
  'Le quartier ajouté par Awa n''apparaît pas chez Binta');
select is((select count(*)::int from public.quartiers where nom = 'Cité Test'), 0, 'Ni dans la table');

-- Commande en ligne
reset role;
set local request.jwt.claims = '{}';
set local role anon;
select is(jsonb_array_length(pg_temp.livraison_vitrine() -> 'quartiers'), 4, 'La vitrine montre les quatre quartiers');
select throws_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('quartier-02')) $$,
  '22023', 'Choisissez le quartier de livraison', 'Le quartier devient obligatoire');
select throws_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('quartier-03', pg_temp.id('cocody')::text)) $$,
  '22023', 'Ce restaurant ne livre pas dans ce quartier', 'Un quartier non desservi est refusé');
select throws_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('quartier-03', 'nimporte')) $$,
  '22023', 'Ce restaurant ne livre pas dans ce quartier', 'Un identifiant invalide est refusé');
select lives_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('quartier-04', pg_temp.id('plateau')::text)) $$,
  'Commande au Plateau');
select lives_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('quartier-04', pg_temp.id('plateau')::text)) $$,
  'Double envoi');
reset role;
select is((select string_agg(adresse_livraison || ' ' || frais_livraison || ' ' || total, ' / ') from public.commandes
           where cle_idempotence = 'web:quartier-04'), 'Plateau · 12 rue Carnot 500 4000',
  'Prix du quartier ajouté une fois, quartier dans l''adresse');

-- Caisse
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select throws_ok($$ select public.creer_commande(pg_temp.id('awa'), pg_temp.panier('quartier-05')) $$,
  '22023', 'Choisissez le quartier de livraison', 'Quartier obligatoire à la caisse');
select lives_ok($$ select public.creer_commande(pg_temp.id('awa'), pg_temp.panier('quartier-06', pg_temp.id('medina')::text)) $$,
  'Livraison gratuite à la Médina');
select lives_ok($$ select public.creer_commande(pg_temp.id('awa'), pg_temp.panier('quartier-07', pg_temp.id('yoff')::text)) $$,
  'Livraison à Yoff');
reset role;
insert into public.codes_promo (restaurant_id, code, pourcentage, debut_le, fin_le)
  values (pg_temp.id('awa'), '2468', 100, now() - interval '1 day', now() + interval '1 day');
set local role authenticated;
select lives_ok($$ select public.creer_commande(pg_temp.id('awa'),
  pg_temp.panier('quartier-08', pg_temp.id('yoff')::text, '{"code_promo": "2468"}')) $$, 'Produits offerts, livraison payante');
reset role;
select results_eq($$ select adresse_livraison, frais_livraison, total, remise, statut_paiement::text from public.commandes
    where cle_idempotence in ('quartier-06', 'quartier-07', 'quartier-08') order by cle_idempotence $$,
  $$ values ('Médina · 12 rue Carnot', 0, 3500, 0, 'non_payee'), ('Yoff · 12 rue Carnot', 2000, 5500, 0, 'non_payee'),
            ('Yoff · 12 rue Carnot', 2000, 5500, 3500, 'non_payee') $$,
  'À la caisse, le prix du quartier s''ajoute au total, hors réduction');

-- Changements
set local role authenticated;
select lives_ok($$ select public.definir_quartiers_livraison(pg_temp.id('awa'),
    jsonb_build_array(jsonb_build_object('id', pg_temp.id('plateau'), 'prix', 700))) $$, 'Awa ne garde que le Plateau');
select is((select string_agg(nom || ' ' || prix, ',') from public.quartiers_restaurant(pg_temp.id('awa'))
           where propre or prix is not null), 'Plateau 700', 'Le quartier ajouté puis décoché disparaît');
reset role;
update public.restaurants set ville = 'Thiès' where id = pg_temp.id('awa');
select is((select count(*)::int from prive.quartiers_desservis(pg_temp.id('awa'))), 0,
  'Après un changement de ville, les quartiers de l''ancienne ne comptent plus');
update public.restaurants set ville = 'Village Inconnu' where id = pg_temp.id('awa');
set local role authenticated;
select throws_ok($$ select public.definir_quartiers_livraison(pg_temp.id('awa'), '[{"nom": "Centre", "prix": 500}]') $$,
  '22023', 'Choisissez d''abord la ville du restaurant', 'Une ville hors liste n''a pas de quartiers');
select lives_ok($$ select public.definir_quartiers_livraison(pg_temp.id('awa'), '[]') $$,
  'Une liste vide reste acceptée');

select * from finish();
rollback;

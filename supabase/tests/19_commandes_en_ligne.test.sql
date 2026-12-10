-- Tests du bloc B18 : panier et click & collect (commande en ligne d'un visiteur).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(29);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants;
insert into ids values ('thieb', gen_random_uuid()), ('cache', gen_random_uuid()), ('jus', gen_random_uuid());
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant select on ids to anon, authenticated;
grant execute on function pg_temp.id(text) to anon, authenticated;

insert into public.produits (id, restaurant_id, nom, prix, visible_marketplace) values
  (pg_temp.id('thieb'), pg_temp.id('awa'), 'Thiéboudienne', 3500, true),
  (pg_temp.id('cache'), pg_temp.id('awa'), 'Repas du personnel', 500, false),
  (pg_temp.id('jus'), pg_temp.id('awa'), 'Jus de bissap', 1000, true);
update public.restaurants set presence_marketplace = 'commande' where id = pg_temp.id('awa');
update public.modes_commande set actif = true where restaurant_id = pg_temp.id('awa') and mode = 'click_collect';
insert into public.horaires_restaurants (restaurant_id, mode, jour_semaine, heure_ouverture, heure_fermeture)
select pg_temp.id('awa'), 'click_collect', j, '00:00', '23:59' from generate_series(1, 7) j;
insert into public.clients (restaurant_id, prenom, telephone) values (pg_temp.id('awa'), 'Fatou', '77 000 00 01');

-- Une commande type : un plat, click & collect, dès que possible.
create function pg_temp.panier(cle text, telephone text default '77 123 45 67', produit text default 'thieb',
  mode text default 'click_collect') returns jsonb language sql stable as $$
  select jsonb_build_object('cle', cle, 'mode', mode,
    'client', jsonb_build_object('prenom', 'Moussa', 'telephone', telephone),
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', pg_temp.id(produit), 'quantite', 2)))
$$;
grant execute on function pg_temp.panier(text, text, text, text) to anon, authenticated;
create temporary table resultats (cle text primary key, valeur jsonb);
grant select, insert on resultats to anon;

-- ---------------------------------------------------------------------------
-- Commande d'un visiteur (R17.3, R17.7)
-- ---------------------------------------------------------------------------
set local role anon;
select throws_ok($$ select public.creer_commande(pg_temp.id('awa'), pg_temp.panier('caisse-0001')) $$,
  '42501', null, 'Un visiteur n''utilise pas la prise de commande de la caisse');
insert into resultats values ('premiere', public.commander_en_ligne('chez-awa', pg_temp.panier('web-000001')));
select is((select valeur ->> 'numero' from resultats where cle = 'premiere'), '1', 'La commande en ligne est créée');
select ok((select valeur ->> 'code_suivi' from resultats where cle = 'premiere') ~ '^[0-9a-f]{32}$',
  'Un lien de suivi unique est rendu');
select is(public.commander_en_ligne('chez-awa', pg_temp.panier('web-000001')) ->> 'numero', '1',
  'Un double envoi rend la même commande');
reset role;
select is((select origine::text || ' ' || statut::text || ' ' || mode::text || ' ' || total from public.commandes),
  'marketplace en_attente click_collect 7000', 'Origine marketplace, en attente d''acceptation, total recalculé en base');
select is((select count(*)::int from public.taches_preparation), 0,
  'Avant l''acceptation, rien ne part en cuisine (R17.8)');
select is((select nouveau from public.historique_commandes where evenement = 'creation'), 'en_attente',
  'L''historique note le statut réel à la création');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select lives_ok($$ select public.changer_statut_commande((select id from public.commandes), 'nouvelle') $$,
  'Le restaurant accepte la commande');
reset role;
select is((select statut::text from public.commandes), 'nouvelle', 'Acceptée, la commande passe en Nouvelle');
select is((select count(*)::int from public.taches_preparation), 1, 'Acceptée, la commande arrive en cuisine');
select is((select prenom_client from public.commandes), 'Moussa', 'Le prénom saisi figure sur la commande');

-- ---------------------------------------------------------------------------
-- Refus (R17.6)
-- ---------------------------------------------------------------------------
set local role anon;
select throws_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('web-000002', produit => 'cache')) $$,
  '22023', 'Un produit n''est plus à la carte', 'Un produit masqué sur la marketplace est refusé');
select throws_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('web-000003', telephone => 'abc')) $$,
  '22023', 'Indiquez un numéro de téléphone valide', 'Le téléphone est obligatoire');
select throws_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('web-000004', mode => 'sur_place')) $$,
  '22023', 'Choisissez le retrait ou la livraison', 'Le sur place ne se commande pas en ligne');
select throws_ok($$ select public.commander_en_ligne('chez-awa',
    pg_temp.panier('web-000005') || '{"programmee_pour": "2020-01-01T12:00:00Z"}') $$,
  '22023', 'Ce créneau est trop proche : choisissez-en un autre', 'Un créneau passé est refusé');
select throws_ok($$ select public.commander_en_ligne('inconnu', pg_temp.panier('web-000006')) $$,
  'P0002', 'Restaurant introuvable', 'Restaurant inconnu');

reset role;
insert into public.ruptures_stock (restaurant_id, cible_type, cible_id, motif)
values (pg_temp.id('awa'), 'produit', pg_temp.id('jus'), 'Plus de bissap');
set local role anon;
select throws_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('web-000007', produit => 'jus')) $$,
  '22023', 'Indisponible : Jus de bissap', 'Un produit en rupture est refusé');

reset role;
update public.restaurants set commandes_en_ligne_fermees_jusqu_au = now() + interval '1 hour' where id = pg_temp.id('awa');
set local role anon;
select throws_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('web-000008')) $$,
  '22023', 'Les commandes en ligne sont momentanément fermées', 'Commandes en ligne fermées');
reset role;
update public.restaurants set commandes_en_ligne_fermees_jusqu_au = null where id = pg_temp.id('awa');
delete from public.horaires_restaurants where restaurant_id = pg_temp.id('awa');
set local role anon;
select throws_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('web-000009')) $$,
  '22023', 'Le restaurant est fermé à cette heure-là', 'Hors des horaires du click & collect');
reset role;
insert into public.horaires_restaurants (restaurant_id, mode, jour_semaine, heure_ouverture, heure_fermeture)
select pg_temp.id('awa'), 'click_collect', j, '00:00', '23:59' from generate_series(1, 7) j;
update public.restaurants set presence_marketplace = 'vitrine' where id = pg_temp.id('awa');
set local role anon;
select throws_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('web-000010')) $$,
  '22023', 'Ce restaurant ne prend pas de commande en ligne', 'Vitrine seule : pas de commande');
reset role;
update public.restaurants set presence_marketplace = 'commande' where id = pg_temp.id('awa');

-- ---------------------------------------------------------------------------
-- Abus et fichier client (R17.13)
-- ---------------------------------------------------------------------------
set local role anon;
select lives_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('web-000011')) $$, 'Deuxième commande');
select lives_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('web-000012')) $$, 'Troisième commande');
select throws_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('web-000013')) $$,
  '22023', 'Trop de commandes en cours avec ce numéro : appelez le restaurant',
  'Pas plus de trois commandes en cours par téléphone');
select lives_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('web-000014', telephone => '77 000 00 01')) $$,
  'Commande avec le numéro d''une cliente connue');
reset role;
select is((select prenom from public.clients where telephone = '77 000 00 01'), 'Fatou',
  'Une commande en ligne ne renomme pas une cliente existante');

-- ---------------------------------------------------------------------------
-- Suivi et créneaux (R17.12, R17.14)
-- ---------------------------------------------------------------------------
set local role anon;
select is(public.suivi_commande((select valeur ->> 'code_suivi' from resultats where cle = 'premiere')) #>> '{lignes,0,nom}',
  'Thiéboudienne', 'Le lien de suivi montre la commande');
select is(public.suivi_commande('0000'), null, 'Un code invalide ne montre rien');
select is((select count(*)::int from public.creneaux_commande('chez-awa', 'click_collect')), 0,
  'Sans commandes programmées, seulement « dès que possible »');
reset role;
update public.parametres_restaurants set commandes_programmees_actives = true where restaurant_id = pg_temp.id('awa');
set local role anon;
select ok((select count(*) from public.creneaux_commande('chez-awa', 'click_collect')) > 10,
  'Créneaux de 15 minutes proposés quand les commandes programmées sont actives');

select * from finish();
rollback;

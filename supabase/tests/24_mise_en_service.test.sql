-- Tests du bloc B23 : mise en service guidée (étapes, commande de test, mise en service).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(16);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'bruno@test.local', '{"prenom":"Bruno"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants;
insert into ids select 'especes', id from public.moyens_paiement where code = 'especes';
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant select, insert on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;

set local role authenticated;
select is(public.etat_mise_en_service(pg_temp.id('awa')) #>> '{faites,produits}', 'false', 'Pas encore de produit');
select is(public.etat_mise_en_service(pg_temp.id('awa')) #>> '{faites,paiements}', 'true',
  'Moyens de paiement prêts dès la création');
select throws_ok($$ select public.creer_commande_test(pg_temp.id('awa')) $$, '22023',
  'Ajoutez d''abord un produit à votre carte', 'La commande de test demande un produit');

-- Étapes passées puis reprises.
select lives_ok($$ select public.passer_etape_mise_en_service(pg_temp.id('awa'), 'imprimantes', true) $$,
  'Passer l''étape imprimantes');
select is(public.etat_mise_en_service(pg_temp.id('awa')) -> 'passees', '["imprimantes"]'::jsonb, 'Étape notée passée');
select lives_ok($$ select public.passer_etape_mise_en_service(pg_temp.id('awa'), 'imprimantes', false) $$,
  'Reprendre l''étape');
select is(public.etat_mise_en_service(pg_temp.id('awa')) -> 'passees', '[]'::jsonb, 'Étape reprise');

-- Commande de test : enregistrée, non encaissable, hors statistiques.
reset role;
-- Un produit avec un choix obligatoire ne peut pas servir de commande de test.
insert into public.produits (restaurant_id, nom, prix, position) values (pg_temp.id('awa'), 'Brochettes', 4000, 0);
insert into public.etapes_composition (restaurant_id, produit_id, titre, obligatoire, choix_min, choix_max, position)
select pg_temp.id('awa'), id, 'Cuisson', true, 1, 1, 1 from public.produits where nom = 'Brochettes';
set local role authenticated;
select throws_ok($$ select public.creer_commande_test(pg_temp.id('awa')) $$, '22023', null,
  'Sans produit simple, la commande de test l''explique');
reset role;
insert into public.produits (restaurant_id, nom, prix, position) values (pg_temp.id('awa'), 'Thiéboudienne', 3500, 1);
set local role authenticated;
insert into ids select 'test', (public.creer_commande_test(pg_temp.id('awa')) ->> 'id')::uuid;
select is((select nom_produit from public.lignes_commande where commande_id = pg_temp.id('test')), 'Thiéboudienne',
  'La commande de test prend le premier produit sans choix obligatoire');
select is((select test from public.commandes where id = pg_temp.id('test')), true, 'Commande marquée test');
select throws_ok($$ select public.enregistrer_encaissement(pg_temp.id('test'), pg_temp.id('especes'), 3500,
  'encaisse-test-1') $$, '22023', 'Commande de test : elle ne s''encaisse pas', 'Pas d''encaissement');
select is(public.statistiques_restaurant(pg_temp.id('awa'), current_date - 1, current_date + 1) ->> 'commandes', '0',
  'Hors des statistiques');
select is(public.etat_mise_en_service(pg_temp.id('awa')) #>> '{faites,commande_test}', 'true', 'Étape faite');

-- Mise en service.
select lives_ok($$ select public.terminer_mise_en_service(pg_temp.id('awa')) $$, 'Mise en service');
select is((select statut::text from public.commandes where id = pg_temp.id('test')), 'annulee',
  'La commande de test est annulée');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000002"}';
select throws_ok($$ select public.etat_mise_en_service(pg_temp.id('awa')) $$, '42501', 'Accès refusé',
  'Bruno n''y a pas accès');

select * from finish();
rollback;

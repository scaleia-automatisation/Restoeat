-- Tests du bloc B6 : catalogue.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(26);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'bruno@test.local', '{"prenom":"Bruno"}'),
  ('cccccccc-0000-0000-0000-000000000003', 'chloe@test.local', '{"prenom":"Chloé"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select * from public.creer_restaurant('Chez Bruno', 'Douala', 'CM', 'XAF', 'Africa/Douala');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants where nom = 'Chez Awa';
insert into ids select 'bruno', id from public.restaurants where nom = 'Chez Bruno';
insert into ids select 'plats', id from public.categories
  where nom = 'Plats' and restaurant_id = (select valeur from ids where cle = 'awa');
insert into ids select 'boissons_bruno', id from public.categories
  where nom = 'Boissons' and restaurant_id = (select valeur from ids where cle = 'bruno');
-- Chloé est serveuse chez Awa : elle lit la carte mais ne la modifie pas.
insert into public.employes (restaurant_id, utilisateur_id, role_id)
select (select valeur from ids where cle = 'awa'), 'cccccccc-0000-0000-0000-000000000003', id
from public.roles where code = 'serveur' and systeme;
grant select, insert on ids to authenticated;
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant execute on function pg_temp.id(text) to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';

-- ---------------------------------------------------------------------------
-- Catégories proposées
-- ---------------------------------------------------------------------------
select is((select count(*)::int from public.categories), 13, 'Awa voit les 13 catégories proposées de son restaurant');
select is((select nom from public.categories order by position limit 1), 'Entrées', 'Les catégories sont dans l''ordre prévu');

-- ---------------------------------------------------------------------------
-- Produits
-- ---------------------------------------------------------------------------
with p as (
  insert into public.produits (restaurant_id, categorie_id, nom, prix, tva_sur_place_pdm, tva_emporter_pdm)
  values (pg_temp.id('awa'), pg_temp.id('plats'), 'Thiéboudienne', 3500, 1800, 1800)
  returning id)
insert into ids select 'thieb', id from p;
select is((select prix from public.produits where id = pg_temp.id('thieb')), 3500, 'Le produit est créé');
select lives_ok($$ insert into public.produits (restaurant_id, nom, prix) values (pg_temp.id('awa'), 'Eau offerte', 0) $$,
  'Un produit peut être gratuit et sans catégorie');
select throws_ok($$ insert into public.produits (restaurant_id, nom, prix) values (pg_temp.id('awa'), 'Erreur', -1) $$,
  '23514', null, 'Un prix négatif est refusé');
select throws_ok($$ insert into public.produits (restaurant_id, nom, prix, tva_sur_place_pdm) values (pg_temp.id('awa'), 'Erreur', 10, 12000) $$,
  '23514', null, 'Un taux de TVA au-delà de 100 % est refusé');
select throws_ok($$ insert into public.produits (restaurant_id, categorie_id, nom, prix) values (pg_temp.id('awa'), pg_temp.id('boissons_bruno'), 'Erreur', 10) $$,
  '23503', null, 'Un produit ne peut pas être rangé dans la catégorie d''un autre restaurant');
select throws_ok($$ insert into public.produits (restaurant_id, nom, prix, image_chemin) values (pg_temp.id('awa'), 'Erreur', 10, 'autre/photo.jpg') $$,
  '23514', null, 'Une image hors du dossier du restaurant est refusée');
select throws_ok($$ delete from public.produits $$, '42501', null, 'Un produit ne se supprime pas, il s''archive');

-- Isolation
select throws_ok($$ insert into public.produits (restaurant_id, nom, prix) values (pg_temp.id('bruno'), 'Intrus', 10) $$,
  '42501', null, 'Awa ne peut pas ajouter de produit chez Bruno');
select is((select count(*)::int from public.categories where restaurant_id = pg_temp.id('bruno')), 0,
  'Awa ne voit pas la carte de Bruno');
update public.produits set prix = 1 where restaurant_id = pg_temp.id('bruno');
reset role;
select is((select count(*)::int from public.produits where restaurant_id = pg_temp.id('bruno') and prix = 1), 0,
  'Awa ne peut pas modifier les produits de Bruno');
set local role authenticated;

-- Équipe
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
select is((select count(*)::int from public.produits), 2, 'La serveuse lit la carte');
select throws_ok($$ insert into public.categories (restaurant_id, nom) values (pg_temp.id('awa'), 'Grillades') $$,
  '42501', null, 'La serveuse ne crée pas de catégorie');
update public.produits set prix = 1;
select is((select count(*)::int from public.produits where prix = 1), 0, 'La serveuse ne change pas les prix');
select throws_ok($$ select public.dupliquer_produit(pg_temp.id('thieb')) $$, 'P0002', null,
  'La serveuse ne duplique pas de produit');

-- ---------------------------------------------------------------------------
-- Ordre, duplication, archivage, suppression de catégorie
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select lives_ok($$ select public.ordonner_categories(pg_temp.id('awa'),
  array[pg_temp.id('plats')] || array(select id from public.categories where id <> pg_temp.id('plats') order by position)) $$,
  'Awa réordonne ses catégories');
select is((select nom from public.categories order by position limit 1), 'Plats', 'Les plats passent en premier');

select lives_ok($$ update public.produits set composition = 'Riz, poisson, légumes' where id = pg_temp.id('thieb') $$,
  'Awa écrit la composition du produit');
insert into ids values ('copie', public.dupliquer_produit(pg_temp.id('thieb')));
select is((select composition from public.produits where id = pg_temp.id('copie')), 'Riz, poisson, légumes',
  'La copie garde la composition');
select is((select nom || ' ' || prix || ' ' || actif from public.produits where id = pg_temp.id('copie')),
  'Thiéboudienne (copie) 3500 false', 'La copie reprend le produit, désactivée');
update public.produits set prix = 4000 where id = pg_temp.id('copie');
select is((select prix from public.produits where id = pg_temp.id('thieb')), 3500, 'Modifier la copie ne touche pas l''original');

select throws_ok($$ delete from public.categories where id = pg_temp.id('plats') $$, 'P0001', null,
  'Une catégorie qui contient des produits ne se supprime pas');
select throws_ok($$ update public.produits set archive_le = now() where id = pg_temp.id('thieb') $$, '23514', null,
  'Un produit actif doit être désactivé avant d''être archivé');
update public.produits set actif = false, archive_le = now() where categorie_id = pg_temp.id('plats');
select lives_ok($$ delete from public.categories where id = pg_temp.id('plats') $$,
  'Une fois ses produits archivés, la catégorie se supprime');
select is((select categorie_id from public.produits where id = pg_temp.id('thieb')), null,
  'Le produit archivé reste, sans catégorie');

select * from finish();
rollback;

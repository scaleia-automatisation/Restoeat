-- Tests : le restaurant choisit son produit vedette (bannière de la marketplace, R17.11).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(10);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('cccccccc-0000-0000-0000-000000000003', 'ines@test.local', '{"prenom":"Inès"}'),
  ('eeeeeeee-0000-0000-0000-000000000005', 'admin@test.local', '{"prenom":"Admin"}');
insert into public.utilisateurs_roles (utilisateur_id, role)
values ('eeeeeeee-0000-0000-0000-000000000005', 'super_admin');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Thiéb', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
select * from public.creer_restaurant('Pizza Plateau', 'Abidjan', 'CI', 'XOF', 'Africa/Abidjan');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants where nom = 'Chez Thiéb';
insert into ids select 'ines', id from public.restaurants where nom = 'Pizza Plateau';
insert into ids values ('thieb', gen_random_uuid()), ('yassa', gen_random_uuid()), ('bissap', gen_random_uuid()),
  ('pizza', gen_random_uuid());
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant select on ids to anon, authenticated;
grant execute on function pg_temp.id(text) to anon, authenticated;

-- Bissap sans photo en premier dans la carte, Thiéboudienne et Yassa avec photo.
insert into public.produits (id, restaurant_id, nom, prix, image_chemin, position) values
  (pg_temp.id('bissap'), pg_temp.id('awa'), 'Jus de bissap', 500, null, 1),
  (pg_temp.id('thieb'), pg_temp.id('awa'), 'Thiéboudienne', 3500, pg_temp.id('awa') || '/produits/thieb.png', 2),
  (pg_temp.id('yassa'), pg_temp.id('awa'), 'Yassa poulet', 3000, pg_temp.id('awa') || '/produits/yassa.png', 3);
insert into public.produits (id, restaurant_id, nom, prix) values
  (pg_temp.id('pizza'), pg_temp.id('ines'), 'Margherita', 4000);
update public.restaurants set presence_marketplace = 'commande' where id in (pg_temp.id('awa'), pg_temp.id('ines'));
insert into public.mises_en_avant (restaurant_id, titre, position) values (pg_temp.id('awa'), 'À la une', 1);

-- Sans choix : premier produit en ligne avec photo, dans l'ordre de la carte.
set local role anon;
select is((select public.marketplace_accueil() -> 'mis_en_avant' -> 0 -> 'produit' ->> 'nom'), 'Thiéboudienne',
  'Sans choix, la bannière prend le premier produit en ligne avec photo');
select is((select public.marketplace_accueil() -> 'mis_en_avant' -> 0 -> 'produit' ->> 'source'), 'automatique',
  'et le signale comme choisi automatiquement');

-- Le restaurateur choisit son produit vedette.
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select lives_ok($$ update public.restaurants set produit_vedette_id = pg_temp.id('yassa') where id = pg_temp.id('awa') $$,
  'Le restaurateur choisit son produit vedette');
select throws_ok($$ update public.restaurants set produit_vedette_id = pg_temp.id('pizza') where id = pg_temp.id('awa') $$,
  '22023', null, 'Il ne peut pas choisir le produit d''un autre restaurant');

set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
update public.restaurants set produit_vedette_id = pg_temp.id('pizza') where id = pg_temp.id('awa');
reset role;
select is((select produit_vedette_id from public.restaurants where id = pg_temp.id('awa')), pg_temp.id('yassa'),
  'Un autre restaurateur ne modifie pas le choix');

set local role anon;
select is((select public.marketplace_accueil() -> 'mis_en_avant' -> 0 -> 'produit' ->> 'nom'), 'Yassa poulet',
  'La bannière montre le produit choisi par le restaurant');
select is((select public.marketplace_accueil() -> 'mis_en_avant' -> 0 -> 'produit' ->> 'source'), 'restaurant',
  'avec sa source');

-- Le choix du restaurant passe avant celui du Super Admin.
reset role;
update public.mises_en_avant set produit_id = pg_temp.id('thieb') where restaurant_id = pg_temp.id('awa');
set local role anon;
select is((select public.marketplace_accueil() -> 'mis_en_avant' -> 0 -> 'produit' ->> 'nom'), 'Yassa poulet',
  'Le choix du restaurant passe avant celui du Super Admin');

-- Produit retiré de la vente en ligne : le choix du Super Admin prend le relais.
reset role;
update public.produits set visible_marketplace = false where id = pg_temp.id('yassa');
set local role anon;
select is((select public.marketplace_accueil() -> 'mis_en_avant' -> 0 -> 'produit' ->> 'nom'), 'Thiéboudienne',
  'Un produit vedette retiré de la vente en ligne est remplacé');

-- Produit supprimé : le choix est effacé.
reset role;
delete from public.produits where id = pg_temp.id('yassa');
select is((select produit_vedette_id from public.restaurants where id = pg_temp.id('awa')), null,
  'Supprimer le produit efface le choix');

select * from finish();
rollback;

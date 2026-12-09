-- Tests : produit vedette des mises en avant (bannière de la marketplace, R17.11).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(8);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('cccccccc-0000-0000-0000-000000000003', 'ines@test.local', '{"prenom":"Inès"}'),
  ('eeeeeeee-0000-0000-0000-000000000005', 'admin@test.local', '{"prenom":"Admin"}');
insert into public.utilisateurs_roles (utilisateur_id, role)
values ('eeeeeeee-0000-0000-0000-000000000005', 'super_admin');
-- Session de connexion dont le code de double authentification (e-mail) a été validé.
insert into auth.sessions (id, user_id) values ('eeeeeeee-0000-0000-0000-000000000005', 'eeeeeeee-0000-0000-0000-000000000005');
insert into public.sessions_double_authentification (session_id, utilisateur_id)
values ('eeeeeeee-0000-0000-0000-000000000005', 'eeeeeeee-0000-0000-0000-000000000005');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Thiéb', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
select * from public.creer_restaurant('Pizza Plateau', 'Abidjan', 'CI', 'XOF', 'Africa/Abidjan');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants where nom = 'Chez Thiéb';
insert into ids select 'ines', id from public.restaurants where nom = 'Pizza Plateau';
insert into ids values ('thieb', gen_random_uuid()), ('cache', gen_random_uuid()), ('pizza', gen_random_uuid());
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant select on ids to anon, authenticated;
grant execute on function pg_temp.id(text) to anon, authenticated;

insert into public.produits (id, restaurant_id, nom, prix, image_chemin, visible_marketplace) values
  (pg_temp.id('thieb'), pg_temp.id('awa'), 'Thiéboudienne', 3500, pg_temp.id('awa') || '/produits/thieb.png', true),
  (pg_temp.id('cache'), pg_temp.id('awa'), 'Plat du personnel', 1000, null, false);
insert into public.produits (id, restaurant_id, nom, prix) values
  (pg_temp.id('pizza'), pg_temp.id('ines'), 'Margherita', 4000);
update public.restaurants set presence_marketplace = 'commande' where id in (pg_temp.id('awa'), pg_temp.id('ines'));

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select throws_ok($$ insert into public.mises_en_avant (restaurant_id, produit_id)
                    values (pg_temp.id('awa'), pg_temp.id('thieb')) $$,
  '42501', null, 'Un restaurateur ne choisit pas lui-même son produit vedette');

set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000005","aal":"aal1","session_id":"eeeeeeee-0000-0000-0000-000000000005"}';
select throws_ok($$ insert into public.mises_en_avant (restaurant_id, produit_id)
                    values (pg_temp.id('awa'), pg_temp.id('pizza')) $$,
  '22023', null, 'Le produit vedette appartient au restaurant mis en avant');
select lives_ok($$ insert into public.mises_en_avant (restaurant_id, produit_id, titre, position)
                   values (pg_temp.id('awa'), pg_temp.id('thieb'), 'Le plat du jour', 1) $$,
  'Le Super Admin met un restaurant en avant avec son produit vedette');
select lives_ok($$ insert into public.mises_en_avant (restaurant_id, produit_id, position)
                   values (pg_temp.id('ines'), null, 2) $$,
  'Une mise en avant sans produit reste possible');

set local role anon;
select is((select public.marketplace_accueil() -> 'mis_en_avant' -> 0 -> 'produit' ->> 'nom'), 'Thiéboudienne',
  'Les visiteurs voient le produit vedette');
select is((select (public.marketplace_accueil() -> 'mis_en_avant' -> 0 -> 'produit' ->> 'prix')::int), 3500,
  'avec son prix');
select is((select public.marketplace_accueil() -> 'mis_en_avant' -> 0 ->> 'devise'), 'XOF',
  'et la devise du restaurant');

-- Un produit retiré de la marketplace n'apparaît plus dans la bannière.
reset role;
update public.produits set visible_marketplace = false where id = pg_temp.id('thieb');
set local role anon;
select ok((select public.marketplace_accueil() -> 'mis_en_avant' -> 0 -> 'produit') = 'null'::jsonb,
  'Un produit masqué de la marketplace sort de la bannière');

select * from finish();
rollback;

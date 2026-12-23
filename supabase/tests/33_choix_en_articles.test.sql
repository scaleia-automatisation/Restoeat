-- Tests : tout choix d'une étape est un article (R5.10).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(10);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'bruno@test.local', '{"prenom":"Bruno"}');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select * from public.creer_restaurant('Chez Bruno', 'Douala', 'CM', 'XAF', 'Africa/Douala');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants where nom = 'Chez Awa';
insert into ids select 'bruno', id from public.restaurants where nom = 'Chez Bruno';
insert into ids select c, gen_random_uuid() from unnest(array['burger', 'soda', 'burger_bruno']) c;
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
insert into public.produits (id, restaurant_id, nom, prix) values
  (pg_temp.id('burger'), pg_temp.id('awa'), 'Burger', 3000),
  (pg_temp.id('soda'), pg_temp.id('awa'), 'Soda', 500),
  (pg_temp.id('burger_bruno'), pg_temp.id('bruno'), 'Burger', 3000);
update public.abonnements set plan_id = (select id from public.plans_tarifaires where code = 'essentielle')
where restaurant_id = pg_temp.id('bruno');
grant select, insert on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
insert into ids values ('cuisson', public.ajouter_etape(pg_temp.id('burger'), 'composition', 'Cuisson', '', true, 1, 1));
insert into ids values ('sup', public.ajouter_etape(pg_temp.id('burger'), 'composition', 'Suppléments', '', false, 0, null));

insert into public.ingredients (restaurant_id, nom) values (pg_temp.id('awa'), 'Bacon');
select lives_ok($$ insert into public.choix_composition (restaurant_id, etape_id, nom, prix_supplement, quantite_max) values
  (pg_temp.id('awa'), pg_temp.id('cuisson'), 'Saignant', 0, 1),
  (pg_temp.id('awa'), pg_temp.id('sup'), 'bacon', 300, 3),
  (pg_temp.id('awa'), pg_temp.id('sup'), 'saignant', 0, 1) $$, 'Des choix saisis par leur nom');
select is((select array_agg(nom order by nom) from public.ingredients), array['Bacon', 'Saignant'],
  'deviennent des articles, sans doublon');
select is((select count(*)::int from public.choix_composition where ingredient_id is null), 0, 'tous reliés');
select is((select array[prix_supplement, quantite_max, prix_quantite_sup] from public.choix_composition where nom = 'bacon'),
  array[300, 3, null], 'en gardant leur prix et leur quantité');
insert into public.choix_composition (restaurant_id, etape_id, nom, produit_lie_id)
  values (pg_temp.id('awa'), pg_temp.id('sup'), 'Boisson', pg_temp.id('soda'));
select is((select ingredient_id from public.choix_composition where nom = 'Boisson'), null, 'Un produit du menu reste un produit');
insert into ids values ('copie', public.dupliquer_produit(pg_temp.id('burger')));
select is((select count(*)::int from public.ingredients), 2, 'Dupliquer un produit ne crée pas d''article en double');
select lives_ok($$ select public.supprimer_article((select id from public.ingredients where nom = 'Bacon')) $$,
  'Un ancien choix se supprime comme un article');
select is((select count(*)::int from public.ingredients where nom = 'Bacon'), 0, 'et ne revient pas');

set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select throws_ok($$ insert into public.choix_composition (restaurant_id, etape_id, nom)
  values (pg_temp.id('awa'), pg_temp.id('cuisson'), 'Intrus') $$, '42501', null, 'Bruno ne crée rien chez Awa');
insert into ids values ('liste', public.ajouter_etape(pg_temp.id('burger_bruno'), 'supplements', 'Suppléments', '', false, 0, null));
insert into public.choix_composition (restaurant_id, etape_id, nom, prix_supplement)
  values (pg_temp.id('bruno'), pg_temp.id('liste'), 'Fromage', 200);
select is((select ingredient_id from public.choix_composition where nom = 'Fromage'), null,
  'En Essentiel, la liste simple fonctionne sans articles');

select * from finish();
rollback;

-- Tests du bloc B7 : variantes, étapes de composition, choix, ingrédients, modèles.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(22);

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
insert into ids select 'burger', id from (
  select gen_random_uuid() as id) x;
insert into public.produits (id, restaurant_id, nom, prix)
select (select valeur from ids where cle = 'burger'), (select valeur from ids where cle = 'awa'), 'Burger', 3000;
insert into ids select 'soda', gen_random_uuid();
insert into public.produits (id, restaurant_id, nom, prix)
select (select valeur from ids where cle = 'soda'), (select valeur from ids where cle = 'awa'), 'Soda', 500;
insert into ids select 'frites_bruno', gen_random_uuid();
insert into public.produits (id, restaurant_id, nom, prix)
select (select valeur from ids where cle = 'frites_bruno'), (select valeur from ids where cle = 'bruno'), 'Frites', 800;
-- Bruno est en formule Essentielle.
update public.abonnements set plan_id = (select id from public.plans_tarifaires where code = 'essentielle')
where restaurant_id = (select valeur from ids where cle = 'bruno');
grant select, insert on ids to authenticated;
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant execute on function pg_temp.id(text) to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';

-- ---------------------------------------------------------------------------
-- Premium (essai) : étapes, choix, variantes, ingrédients
-- ---------------------------------------------------------------------------
insert into ids values ('etape_pain',
  public.ajouter_etape(pg_temp.id('burger'), 'composition', 'Choix du pain', '', true, 1, 1));
insert into ids values ('etape_sup',
  public.ajouter_etape(pg_temp.id('burger'), 'supplements', 'Suppléments', '', false, 0, null));
select is((select array_agg(position order by position) from public.etapes_composition), array[1, 2],
  'Les étapes sont numérotées dans l''ordre d''ajout');
select throws_ok($$ select public.ajouter_etape(pg_temp.id('burger'), 'composition', 'Erreur', '', true, 3, 2) $$,
  '23514', null, 'Un minimum supérieur au maximum est refusé');
select lives_ok($$ insert into public.choix_composition (restaurant_id, etape_id, nom, prix_supplement, quantite_max)
  values (pg_temp.id('awa'), pg_temp.id('etape_sup'), 'Bacon', 300, 3) $$, 'Un supplément payant avec quantité (bacon × 3)');
select lives_ok($$ insert into public.choix_composition (restaurant_id, etape_id, nom, produit_lie_id)
  values (pg_temp.id('awa'), pg_temp.id('etape_pain'), 'Soda du menu', pg_temp.id('soda')) $$,
  'Un choix de menu peut être un vrai produit');
select throws_ok($$ insert into public.choix_composition (restaurant_id, etape_id, nom, produit_lie_id)
  values (pg_temp.id('awa'), pg_temp.id('etape_pain'), 'Intrus', pg_temp.id('frites_bruno')) $$,
  '23503', null, 'Un menu ne peut pas contenir le produit d''un autre restaurant');
select lives_ok($$ insert into public.variantes_produits (restaurant_id, produit_id, nom, prix)
  values (pg_temp.id('awa'), pg_temp.id('burger'), 'Double', 4200) $$, 'Une variante « Double »');
insert into ids select 'oignon', id from (
  select gen_random_uuid() as id) x;
insert into public.ingredients (id, restaurant_id, nom) values (pg_temp.id('oignon'), pg_temp.id('awa'), 'Oignon');
select lives_ok($$ insert into public.ingredients_produits (restaurant_id, produit_id, ingredient_id)
  values (pg_temp.id('awa'), pg_temp.id('burger'), pg_temp.id('oignon')) $$, 'Le burger contient de l''oignon');

-- Déplacement et suppression d'étape
select lives_ok($$ select public.deplacer_etape(pg_temp.id('etape_sup'), -1) $$, 'Les suppléments passent en premier');
select is((select titre from public.etapes_composition where position = 1), 'Suppléments', 'Ordre des étapes mis à jour');

-- 15 étapes au maximum
select public.ajouter_etape(pg_temp.id('burger'), 'supplements', 'Étape ' || n, '', false, 0, null)
from generate_series(3, 15) n;
select throws_ok($$ select public.ajouter_etape(pg_temp.id('burger'), 'supplements', 'Seizième', '', false, 0, null) $$,
  'P0001', null, 'Un produit a 15 étapes au maximum');
delete from public.etapes_composition where produit_id = pg_temp.id('burger') and titre like 'Étape %';
select is((select max(position) from public.etapes_composition where produit_id = pg_temp.id('burger')), 2,
  'Après suppression, les positions restent continues');

-- ---------------------------------------------------------------------------
-- Duplication et modèles : des copies indépendantes
-- ---------------------------------------------------------------------------
insert into ids values ('copie', public.dupliquer_produit(pg_temp.id('burger')));
select is((select count(*)::int from public.etapes_composition where produit_id = pg_temp.id('copie')), 2,
  'La copie a ses propres étapes');
select is((select count(*)::int from public.choix_composition c join public.etapes_composition e on e.id = c.etape_id
  where e.produit_id = pg_temp.id('copie')), 2, 'et ses propres choix');
select is((select count(*)::int from public.variantes_produits where produit_id = pg_temp.id('copie')), 1, 'et sa variante');
select is((select count(*)::int from public.ingredients_produits where produit_id = pg_temp.id('copie')), 1, 'et ses ingrédients');
update public.choix_composition set prix_supplement = 999
where etape_id in (select id from public.etapes_composition where produit_id = pg_temp.id('copie'));
select is((select prix_supplement from public.choix_composition where nom = 'Bacon' and etape_id = pg_temp.id('etape_sup')), 300,
  'Modifier la copie ne touche pas l''original');

insert into ids values ('modele', public.creer_modele_depuis_produit(pg_temp.id('burger'), 'Composition burger'));
select is(public.appliquer_modele(pg_temp.id('modele'), array[pg_temp.id('soda')]), 1, 'Le modèle est appliqué au soda');
select is((select count(*)::int from public.etapes_composition where produit_id = pg_temp.id('soda')), 2,
  'Le soda reçoit une copie des étapes');

-- Isolation
select throws_ok($$ insert into public.etapes_composition (restaurant_id, produit_id, titre, position)
  values (pg_temp.id('bruno'), pg_temp.id('frites_bruno'), 'Intrus', 1) $$, '42501', null,
  'Awa ne modifie pas les produits de Bruno');

-- ---------------------------------------------------------------------------
-- Essentielle : une liste de suppléments simples
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select throws_ok($$ select public.ajouter_etape(pg_temp.id('frites_bruno'), 'composition', 'Cuisson', '', true, 1, 1) $$,
  'P0001', null, 'En Essentielle, pas d''étape de composition');
insert into ids values ('sauces', public.ajouter_etape(pg_temp.id('frites_bruno'), 'supplements', 'Sauces', '', false, 0, null));
select throws_ok($$ select public.ajouter_etape(pg_temp.id('frites_bruno'), 'supplements', 'Autre', '', false, 0, null) $$,
  'P0001', null, 'En Essentielle, une seule liste de suppléments par produit');
select throws_ok($$ insert into public.variantes_produits (restaurant_id, produit_id, nom, prix)
  values (pg_temp.id('bruno'), pg_temp.id('frites_bruno'), 'Grande', 1000) $$, 'P0001', null,
  'En Essentielle, pas de variantes');

select * from finish();
rollback;

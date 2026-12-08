-- Tests du bloc B22 : organisations multi-établissements (regroupement, catalogue central,
-- prix communs ou spécifiques, surcharges locales, comparaison).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(23);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'bruno@test.local', '{"prenom":"Bruno"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Awa Plateau', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
select * from public.creer_restaurant('Awa Almadies', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
select * from public.creer_restaurant('Awa Paris', 'Paris', 'FR', 'EUR', 'Europe/Paris');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000002"}';
select * from public.creer_restaurant('Chez Bruno', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'plateau', id from public.restaurants where slug = 'awa-plateau';
insert into ids select 'almadies', id from public.restaurants where slug = 'awa-almadies';
insert into ids select 'bruno', id from public.restaurants where slug = 'chez-bruno';
insert into ids select 'org', organisation_id from public.restaurants where slug = 'awa-plateau';
insert into ids select 'paris', id from public.restaurants where slug = 'awa-paris';
insert into ids select 'org_almadies', organisation_id from public.restaurants where slug = 'awa-almadies';
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant select, insert on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';

-- 1. Regroupement : Awa rattache son deuxième restaurant ; pas celui de Bruno.
select is(jsonb_array_length(public.mon_organisation(pg_temp.id('plateau')) -> 'rattachables'), 2,
  'Awa peut rattacher son autre restaurant');
select throws_ok($$ select public.rattacher_restaurant(pg_temp.id('org'), pg_temp.id('paris')) $$,
  '22023', 'Les restaurants d''un groupe utilisent la même monnaie', 'Une seule monnaie par groupe');
select lives_ok($$ select public.rattacher_restaurant(pg_temp.id('org'), pg_temp.id('almadies')) $$,
  'Rattachement des Almadies');
select is(jsonb_array_length(public.mon_organisation(pg_temp.id('plateau')) -> 'restaurants'), 2,
  'Deux restaurants dans le groupe');
select throws_ok($$ select public.rattacher_restaurant(pg_temp.id('org'), pg_temp.id('bruno')) $$,
  '42501', 'Seul le propriétaire du restaurant peut le rattacher', 'Le restaurant de Bruno reste à Bruno');
reset role;
select is((select count(*)::integer from public.organisations where id = pg_temp.id('org_almadies')), 0,
  'L''ancienne organisation vide disparaît');
set local role authenticated;

-- 2. Catalogue central : produit commun déployé sur les deux restaurants.
insert into ids select 'yassa', public.enregistrer_produit_organisation(pg_temp.id('org'), null, 'Yassa poulet',
  'Poulet mariné aux oignons', 3000, 'Plats', true);
select throws_ok($$ select public.enregistrer_produit_organisation(pg_temp.id('org'), null, 'yassa poulet', null,
  1000, null, true) $$, '22023', 'Un produit commun porte déjà ce nom', 'Nom unique dans le groupe');
select is(public.deployer_produit_organisation(pg_temp.id('yassa'),
  array[pg_temp.id('plateau'), pg_temp.id('almadies')]), 2, 'Déployé sur deux restaurants');
select is((select count(*)::integer from public.produits where produit_organisation_id = pg_temp.id('yassa')
           and prix = 3000 and categorie_id is not null), 2, 'Même prix et catégorie créée sur place');
select lives_ok($$ select public.deployer_produit_organisation(pg_temp.id('yassa'),
  array[pg_temp.id('plateau'), pg_temp.id('almadies')]) $$, 'Redéployer ne crée pas de doublon');
select is((select count(*)::integer from public.produits where produit_organisation_id = pg_temp.id('yassa')), 2,
  'Toujours deux produits');

-- 3. Prix spécifique, puis modification du prix commun.
select lives_ok($$ select public.definir_prix_restaurant(pg_temp.id('yassa'), pg_temp.id('almadies'), 3500) $$,
  'Prix spécifique aux Almadies');
select lives_ok($$ select public.enregistrer_produit_organisation(pg_temp.id('org'), pg_temp.id('yassa'),
  'Yassa poulet', 'Poulet mariné', 3200, 'Plats', true) $$, 'Nouveau prix commun');
select is((select prix from public.produits where produit_organisation_id = pg_temp.id('yassa')
           and restaurant_id = pg_temp.id('plateau')), 3200, 'Le prix commun se répercute');
select is((select prix from public.produits where produit_organisation_id = pg_temp.id('yassa')
           and restaurant_id = pg_temp.id('almadies')), 3500, 'Le prix spécifique est gardé');
select lives_ok($$ select public.definir_prix_restaurant(pg_temp.id('yassa'), pg_temp.id('almadies'), null) $$,
  'Retour au prix commun');
select is((select prix from public.produits where produit_organisation_id = pg_temp.id('yassa')
           and restaurant_id = pg_temp.id('almadies')), 3200, 'Prix commun rétabli');

-- 4. Surcharges locales interdites : le restaurant ne change plus le prix sur place.
select lives_ok($$ select public.regler_organisation(pg_temp.id('org'), 'Groupe Awa', false) $$,
  'Surcharges locales interdites');
select throws_ok($$ update public.produits set prix = 100 where produit_organisation_id = pg_temp.id('yassa')
  and restaurant_id = pg_temp.id('plateau') $$, '42501',
  'Produit commun de l''organisation : modification locale non autorisée', 'Modification locale refusée');
select lives_ok($$ update public.produits set visible_marketplace = false
  where produit_organisation_id = pg_temp.id('yassa') and restaurant_id = pg_temp.id('plateau') $$,
  'Les autres réglages restent libres');

-- 5. Retrait, comparaison et droits.
select lives_ok($$ select public.deployer_produit_organisation(pg_temp.id('yassa'), array[pg_temp.id('plateau')]) $$,
  'Retrait des Almadies');
select is(jsonb_array_length(public.comparaison_organisation(pg_temp.id('org'), current_date - 7, current_date)), 2,
  'La comparaison montre les deux restaurants');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000002"}';
select throws_ok($$ select public.mon_organisation(pg_temp.id('plateau')) $$, '42501', 'Accès refusé',
  'Bruno ne voit pas le groupe d''Awa');

select * from finish();
rollback;

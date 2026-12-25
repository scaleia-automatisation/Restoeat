-- Modèles de produit : enregistrer toute la configuration d'un produit et l'importer dans un autre (R5.17).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(27);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'bruno@test.local', '{"prenom":"Bruno"}');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select * from public.creer_restaurant('Chez Bruno', 'Douala', 'CM', 'XAF', 'Africa/Douala');
reset role;

create temporary table ids (cle text primary key, valeur uuid not null default gen_random_uuid());
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
insert into ids select 'awa', id from public.restaurants where nom = 'Chez Awa';
insert into ids select 'bruno', id from public.restaurants where nom = 'Chez Bruno';
insert into ids select 'burgers', id from public.categories where nom = 'Burgers' and restaurant_id = pg_temp.id('awa');
insert into ids select 'plats', id from public.categories where nom = 'Plats' and restaurant_id = pg_temp.id('awa');
insert into ids (cle) values ('burger'), ('wrap'), ('soda'), ('jus'), ('frites_bruno'), ('grill'), ('froid'),
  ('pain'), ('bacon'), ('oignon'), ('viandes');
insert into public.produits (id, restaurant_id, categorie_id, nom, prix, temps_preparation_minutes, imprime_etiquette) values
  (pg_temp.id('burger'), pg_temp.id('awa'), pg_temp.id('burgers'), 'Burger', 3000, 12, true),
  (pg_temp.id('wrap'), pg_temp.id('awa'), pg_temp.id('plats'), 'Wrap', 2500, null, false),
  (pg_temp.id('soda'), pg_temp.id('awa'), null, 'Soda', 500, null, false),
  (pg_temp.id('jus'), pg_temp.id('awa'), null, 'Jus', 700, null, false),
  (pg_temp.id('frites_bruno'), pg_temp.id('bruno'), null, 'Frites', 800, null, false);
insert into public.postes_preparation (id, restaurant_id, nom) values
  (pg_temp.id('grill'), pg_temp.id('awa'), 'Grill'), (pg_temp.id('froid'), pg_temp.id('awa'), 'Froid');
insert into public.produits_postes (restaurant_id, produit_id, poste_id, ordre) values
  (pg_temp.id('awa'), pg_temp.id('burger'), pg_temp.id('grill'), 0),
  (pg_temp.id('awa'), pg_temp.id('wrap'), pg_temp.id('froid'), 0);
insert into public.ingredients (id, restaurant_id, nom) values (pg_temp.id('pain'), pg_temp.id('awa'), 'Pain noir'),
  (pg_temp.id('bacon'), pg_temp.id('awa'), 'Bacon'), (pg_temp.id('oignon'), pg_temp.id('awa'), 'Oignon');
insert into public.groupes_articles (id, restaurant_id, nom) values (pg_temp.id('viandes'), pg_temp.id('awa'), 'Viandes');
insert into public.articles_groupes (restaurant_id, groupe_id, ingredient_id)
values (pg_temp.id('awa'), pg_temp.id('viandes'), pg_temp.id('bacon'));
insert into public.ingredients_produits (restaurant_id, produit_id, ingredient_id)
values (pg_temp.id('awa'), pg_temp.id('burger'), pg_temp.id('oignon'));
insert into public.variantes_produits (restaurant_id, produit_id, nom, prix, position) values
  (pg_temp.id('awa'), pg_temp.id('burger'), 'Double', 4200, 1), (pg_temp.id('awa'), pg_temp.id('wrap'), 'Mini', 1500, 1);
insert into public.disponibilites_produits (restaurant_id, produit_id, jours_semaine, heure_debut, heure_fin)
values (pg_temp.id('awa'), pg_temp.id('burger'), array[1, 2, 3], '11:00', '15:00');
grant select, insert on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
insert into ids values ('etape_pain', public.ajouter_etape(pg_temp.id('burger'), 'composition', 'Pain', '', true, 1, 1)),
  ('etape_viande', public.ajouter_etape(pg_temp.id('burger'), 'composition', 'Viande', '', false, 0, 3)),
  ('etape_wrap', public.ajouter_etape(pg_temp.id('wrap'), 'composition', 'Ancienne étape', '', false, 0, null));
select public.ajouter_articles_etape(pg_temp.id('etape_pain'), array[pg_temp.id('pain')]);
select public.ajouter_articles_etape(pg_temp.id('etape_viande'), null, pg_temp.id('viandes'));
update public.choix_composition set prix_supplement = 300, quantite_max = 3 where ingredient_id = pg_temp.id('bacon');
insert into public.choix_composition (restaurant_id, etape_id, nom, produit_lie_id, position) values
  (pg_temp.id('awa'), pg_temp.id('etape_viande'), 'Soda', pg_temp.id('soda'), 8),
  (pg_temp.id('awa'), pg_temp.id('etape_viande'), 'Wrap', pg_temp.id('wrap'), 9);

-- Enregistrement
insert into ids values ('modele', public.enregistrer_modele_produit(pg_temp.id('burger'), ' Base burger '));
select results_eq($$ select nom, jsonb_array_length(contenu), produit_origine_id from public.configurations_produits $$,
  $$ values ('Base burger', 2, pg_temp.id('burger')) $$, 'Le modèle garde son nom, ses étapes et son produit d''origine');
select throws_ok($$ select public.enregistrer_modele_produit(pg_temp.id('burger'), 'base BURGER') $$, '23505', null,
  'Un nom déjà pris est refusé');
select is(public.enregistrer_modele_produit(pg_temp.id('burger'), 'Base burger', true), pg_temp.id('modele'),
  'Sauf pour remplacer le modèle existant');

-- Import : un article renommé entre-temps garde son nouveau nom.
update public.ingredients set nom = 'Pain complet' where id = pg_temp.id('pain');
select is(public.importer_modele_produit(pg_temp.id('modele'), pg_temp.id('wrap')), 1,
  'Le wrap ne se propose pas lui-même : un choix est laissé de côté');
select results_eq($$ select nom, prix from public.produits where id = pg_temp.id('wrap') $$, $$ values ('Wrap', 2500) $$,
  'Le nom et le prix ne changent pas');
select results_eq($$ select titre, position, obligatoire, choix_max from public.etapes_composition
  where produit_id = pg_temp.id('wrap') order by position $$,
  $$ values ('Pain', 1, true, 1), ('Viande', 2, false, 3) $$, 'Ses étapes sont remplacées');
select results_eq($$ select c.nom, c.ingredient_id, c.groupe_id, c.prix_supplement, c.quantite_max
  from public.choix_composition c join public.etapes_composition e on e.id = c.etape_id
  where e.produit_id = pg_temp.id('wrap') order by e.position, c.position $$,
  $$ values ('Pain complet', pg_temp.id('pain'), null::uuid, 0, 1),
    ('Bacon', pg_temp.id('bacon'), pg_temp.id('viandes'), 300, 3), ('Soda', null, null, 0, 1) $$,
  'avec les mêmes articles, groupes, prix et quantités');
select is((select count(*)::int from public.ingredients), 3, 'Aucun article n''est recopié');
select is((select count(*)::int from public.groupes_articles), 1, 'ni aucun groupe');
select results_eq($$ select categorie_id, temps_preparation_minutes, imprime_etiquette from public.produits
  where id = pg_temp.id('wrap') $$, $$ values (pg_temp.id('burgers'), 12, true) $$,
  'La catégorie, le temps et l''étiquette suivent');
select results_eq($$ select poste_id from public.produits_postes where produit_id = pg_temp.id('wrap') $$,
  $$ values (pg_temp.id('grill')) $$, 'et les postes de préparation');
select results_eq($$ select nom, prix from public.variantes_produits where produit_id = pg_temp.id('wrap') $$,
  $$ values ('Double', 4200) $$, 'et les variantes');
select results_eq($$ select ingredient_id from public.ingredients_produits where produit_id = pg_temp.id('wrap') $$,
  $$ values (pg_temp.id('oignon')) $$, 'et les ingrédients');
select results_eq($$ select jours_semaine, heure_debut from public.disponibilites_produits
  where produit_id = pg_temp.id('wrap') $$, $$ values (array[1, 2, 3], '11:00'::time) $$, 'et les plages de vente');
select lives_ok($$ select public.importer_modele_produit(pg_temp.id('modele'), pg_temp.id('wrap')) $$,
  'Importer deux fois est possible');
select is((select count(*)::int from public.etapes_composition where produit_id = pg_temp.id('wrap')), 2,
  'sans doubler les étapes');
select is((select count(*)::int from public.etapes_composition where produit_id = pg_temp.id('burger')), 2,
  'Le produit d''origine ne change pas');

-- Ce que le modèle ne contient pas reste tel quel ; un article ou un poste supprimé est ignoré.
insert into ids values ('modele_soda', public.enregistrer_modele_produit(pg_temp.id('soda'), 'Boisson'));
select is(public.importer_modele_produit(pg_temp.id('modele_soda'), pg_temp.id('wrap')), 0, 'Un modèle presque vide s''importe');
select is((select (select count(*) from public.etapes_composition where produit_id = pg_temp.id('wrap'))
  + (select count(*) from public.produits_postes where produit_id = pg_temp.id('wrap'))
  + (select count(*) from public.variantes_produits where produit_id = pg_temp.id('wrap')))::int, 4,
  'et ne vide pas le produit');
select public.supprimer_article(pg_temp.id('bacon'));
select is(public.importer_modele_produit(pg_temp.id('modele'), pg_temp.id('jus')), 1, 'Un article supprimé est laissé de côté');
select is((select count(*)::int from public.ingredients where nom = 'Bacon'), 0, 'et n''est pas recréé');

-- Un ancien modèle ne contient que des étapes.
insert into ids values ('ancien', public.creer_modele_depuis_produit(pg_temp.id('burger'), 'Ancien'));
select lives_ok($$ select public.importer_modele_produit(pg_temp.id('ancien'), pg_temp.id('soda')) $$,
  'Un ancien modèle s''importe aussi');
select is((select categorie_id from public.produits where id = pg_temp.id('soda')), null, 'sans toucher aux réglages');

-- Isolation et formule
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select is((select count(*)::int from public.configurations_produits), 0, 'Bruno ne voit pas les modèles d''Awa');
select throws_ok($$ select public.importer_modele_produit(pg_temp.id('modele'), pg_temp.id('frites_bruno')) $$, 'P0002',
  null, 'et ne peut pas les importer');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select throws_ok($$ select public.importer_modele_produit(pg_temp.id('modele'), pg_temp.id('frites_bruno')) $$, 'P0002',
  null, 'Awa n''importe rien chez Bruno');
reset role;
update public.abonnements set plan_id = (select id from public.plans_tarifaires where code = 'essentielle')
where restaurant_id = pg_temp.id('bruno');
set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select throws_ok($$ select public.enregistrer_modele_produit(pg_temp.id('frites_bruno'), 'Frites') $$, 'P0001', null,
  'En Essentiel, pas de modèle');

select * from finish();
rollback;

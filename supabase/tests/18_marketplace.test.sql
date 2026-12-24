-- Tests du bloc B17 : découverte, vitrines, catégories de cuisine et mises en avant.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(32);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'kofi@test.local', '{"prenom":"Kofi"}'),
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
insert into ids select 'senegalaise', id from public.categories_cuisine where slug = 'senegalaise';
insert into ids select 'grillades', id from public.categories_cuisine where slug = 'grillades';
insert into ids select 'pizzas', id from public.categories_cuisine where slug = 'pizzas';
insert into ids select 'burgers', id from public.categories_cuisine where slug = 'burgers';
insert into ids values ('plats', gen_random_uuid()), ('thieb', gen_random_uuid()), ('yassa', gen_random_uuid()),
  ('cache', gen_random_uuid()), ('pizza', gen_random_uuid());
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant select on ids to anon, authenticated;
grant execute on function pg_temp.id(text) to anon, authenticated;

insert into public.categories (id, restaurant_id, nom) values (pg_temp.id('plats'), pg_temp.id('awa'), 'Plats');
insert into public.produits (id, restaurant_id, categorie_id, nom, prix, visible_marketplace) values
  (pg_temp.id('thieb'), pg_temp.id('awa'), pg_temp.id('plats'), 'Thiéboudienne', 3500, true),
  (pg_temp.id('yassa'), pg_temp.id('awa'), pg_temp.id('plats'), 'Yassa poulet', 3000, true),
  (pg_temp.id('cache'), pg_temp.id('awa'), pg_temp.id('plats'), 'Plat du personnel', 1000, false);
insert into public.produits (id, restaurant_id, nom, prix) values
  (pg_temp.id('pizza'), pg_temp.id('ines'), 'Margherita', 4000);
insert into public.etapes_composition (restaurant_id, produit_id, titre, obligatoire, choix_min, choix_max, position)
values (pg_temp.id('awa'), pg_temp.id('thieb'), 'Accompagnement', true, 1, 1, 1);
insert into public.choix_composition (restaurant_id, etape_id, nom, prix_supplement)
select pg_temp.id('awa'), id, 'Riz rouge', 0 from public.etapes_composition;
update public.restaurants set latitude = 14.6928, longitude = -17.4467 where id = pg_temp.id('awa');
update public.restaurants set latitude = 5.3600, longitude = -4.0083 where id = pg_temp.id('ines');
-- Ouvert tous les jours, toute la journée, sur place.
insert into public.horaires_restaurants (restaurant_id, mode, jour_semaine, heure_ouverture, heure_fermeture)
select pg_temp.id('awa'), 'sur_place', j, '00:00', '23:59' from generate_series(1, 7) j;

-- ---------------------------------------------------------------------------
-- Catégories de cuisine (R17.9, R17.11)
-- ---------------------------------------------------------------------------
set local role anon;
select ok((select count(*) from public.categories_cuisine) >= 10, 'Les visiteurs lisent les catégories de cuisine');
select throws_ok($$ select * from public.restaurants $$, '42501', null, 'Les visiteurs ne lisent pas les restaurants');
select throws_ok($$ select * from public.produits $$, '42501', null, 'Les visiteurs ne lisent pas les produits');
select is(public.vitrine_restaurant('chez-thieb'), null, 'Sans présence marketplace, pas de vitrine');
select is((select count(*)::int from public.marketplace_restaurants()), 0, 'Aucun restaurant visible au départ');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select throws_ok($$ insert into public.categories_cuisine (nom, slug) values ('Fusion', 'fusion') $$,
  '42501', null, 'Un restaurateur ne crée pas de catégorie de cuisine');
select throws_ok($$ select public.definir_cuisines_restaurant(pg_temp.id('awa'),
    array[pg_temp.id('senegalaise'), pg_temp.id('grillades'), pg_temp.id('pizzas'), pg_temp.id('burgers')]) $$,
  '22023', 'Trois cuisines au maximum', 'Au plus trois cuisines');
select lives_ok($$ select public.definir_cuisines_restaurant(pg_temp.id('awa'),
    array[pg_temp.id('senegalaise'), pg_temp.id('grillades')]) $$, 'Le restaurant choisit ses cuisines');
select throws_ok($$ select public.definir_cuisines_restaurant(pg_temp.id('ines'), array[pg_temp.id('pizzas')]) $$,
  '42501', 'Accès refusé', 'Pas de réglage chez un autre restaurant');
select lives_ok($$ update public.restaurants set presence_marketplace = 'vitrine',
    description_vitrine = 'Cuisine sénégalaise maison' where id = pg_temp.id('awa') $$,
  'Le restaurant publie sa vitrine');
select throws_ok($$ update public.restaurants set statut = 'suspendu' where id = pg_temp.id('awa') $$,
  '42501', null, 'Le statut reste hors de portée du restaurant');

set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000005","aal":"aal1","session_id":"eeeeeeee-0000-0000-0000-000000000005"}';
select lives_ok($$ insert into public.categories_cuisine (nom, slug, position) values ('Fusion', 'fusion', 99) $$,
  'Le Super Admin crée une catégorie de cuisine');
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
select lives_ok($$ select public.definir_cuisines_restaurant(pg_temp.id('ines'), array[pg_temp.id('pizzas')]) $$,
  'Deuxième restaurant : pizzas');
update public.restaurants set presence_marketplace = 'commande' where id = pg_temp.id('ines');
select throws_ok($$ insert into public.mises_en_avant (restaurant_id) values (pg_temp.id('ines')) $$,
  '42501', null, 'Un restaurateur ne se met pas en avant lui-même');
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000005","aal":"aal1","session_id":"eeeeeeee-0000-0000-0000-000000000005"}';
select lives_ok($$ insert into public.mises_en_avant (restaurant_id, titre) values (pg_temp.id('ines'), 'Nouveau') $$,
  'Le Super Admin met un restaurant en avant');

-- ---------------------------------------------------------------------------
-- Recherche publique (R17.1, R17.2)
-- ---------------------------------------------------------------------------
set local role anon;
select is((select array_agg(slug order by slug) from public.marketplace_restaurants()),
  array['chez-thieb', 'pizza-plateau'], 'Les deux vitrines sont visibles');
select is((select slug from public.marketplace_restaurants() limit 1), 'pizza-plateau',
  'Le restaurant mis en avant passe en premier');
select is((select array_agg(slug) from public.marketplace_restaurants('THIEB')), array['chez-thieb'],
  'Recherche par nom, sans accents ni majuscules');
select is((select array_agg(slug) from public.marketplace_restaurants('sénégal')), array['chez-thieb'],
  'Recherche par nom de cuisine');
select is((select array_agg(slug) from public.marketplace_restaurants(cuisine => 'pizzas')), array['pizza-plateau'],
  'Filtre par catégorie de cuisine');
select is((select array_agg(slug) from public.marketplace_restaurants(ville_cherchee => 'abidjan')), array['pizza-plateau'],
  'Filtre par ville');
select is((select array_agg(slug) from public.marketplace_restaurants(ouverts_seulement => true)), array['chez-thieb'],
  'Filtre « ouvert maintenant »');
select is((select distance_km from public.marketplace_restaurants(latitude_client => 14.7167, longitude_client => -17.4677)
           where slug = 'chez-thieb'), 3.5, 'Distance calculée depuis la position du client');
select is((select cuisines from public.marketplace_restaurants() where slug = 'chez-thieb'),
  array['Sénégalaise', 'Grillades'], 'Cuisines affichées dans l''ordre de la plateforme');
select is((select commande_en_ligne from public.marketplace_restaurants() where slug = 'pizza-plateau'), false,
  'Pas de commande en ligne sans click & collect ni livraison actifs');

-- ---------------------------------------------------------------------------
-- Vitrine et détail produit (R17.10)
-- ---------------------------------------------------------------------------
select is((select jsonb_array_length(public.vitrine_restaurant('chez-thieb') -> 'produits')), 2,
  'Les produits masqués sur la marketplace ne sont pas publiés');
select is(public.vitrine_restaurant('chez-thieb') #>> '{restaurant,description}', 'Cuisine sénégalaise maison',
  'La description de la vitrine est publiée');

reset role;
insert into public.ruptures_stock (restaurant_id, cible_type, cible_id, motif)
values (pg_temp.id('awa'), 'produit', pg_temp.id('yassa'), 'Plus de poulet');
update public.produits set composition = 'Riz, poisson' where id = pg_temp.id('thieb');
set local role anon;
select is((select p ->> 'disponible' from jsonb_array_elements(public.vitrine_restaurant('chez-thieb') -> 'produits') p
           where p ->> 'nom' = 'Yassa poulet'), 'false', 'Un produit en rupture est affiché indisponible');
select is(public.produit_vitrine('chez-thieb', pg_temp.id('thieb')) #>> '{etapes,0,choix,0,nom}', 'Riz rouge',
  'Le détail produit liste les étapes et leurs choix');
select is(public.produit_vitrine('chez-thieb', pg_temp.id('thieb')) ->> 'composition', 'Riz, poisson',
  'Le détail produit donne la composition');
select is(public.produit_vitrine('chez-thieb', pg_temp.id('pizza')), null,
  'Un produit d''un autre restaurant n''est pas servi');

reset role;
update public.restaurants set statut = 'suspendu' where id = pg_temp.id('awa');
set local role anon;
select is(public.vitrine_restaurant('chez-thieb'), null, 'Un restaurant suspendu disparaît de la marketplace');

select * from finish();
rollback;

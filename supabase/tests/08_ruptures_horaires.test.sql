-- Tests du bloc B8 : ruptures, disponibilités, horaires.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(25);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('cccccccc-0000-0000-0000-000000000003', 'chloe@test.local', '{"prenom":"Chloé"}'),
  ('dddddddd-0000-0000-0000-000000000004', 'dan@test.local', '{"prenom":"Dan"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
-- Dakar est à l'heure UTC : les heures des tests sont faciles à lire.
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants;
insert into ids values ('burger', gen_random_uuid()), ('menu', gen_random_uuid()), ('soda', gen_random_uuid()),
  ('oignon', gen_random_uuid()), ('etape', gen_random_uuid()), ('choix_soda', gen_random_uuid()),
  ('petit_dej', gen_random_uuid());
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
insert into public.produits (id, restaurant_id, nom, prix) values
  (pg_temp.id('burger'), pg_temp.id('awa'), 'Burger', 3000),
  (pg_temp.id('menu'), pg_temp.id('awa'), 'Menu', 4000),
  (pg_temp.id('soda'), pg_temp.id('awa'), 'Soda', 500),
  (pg_temp.id('petit_dej'), pg_temp.id('awa'), 'Petit-déjeuner', 1500);
insert into public.ingredients (id, restaurant_id, nom) values (pg_temp.id('oignon'), pg_temp.id('awa'), 'Oignon');
insert into public.ingredients_produits (restaurant_id, produit_id, ingredient_id)
values (pg_temp.id('awa'), pg_temp.id('burger'), pg_temp.id('oignon'));
insert into public.etapes_composition (id, restaurant_id, produit_id, type, titre, obligatoire, choix_min, choix_max, position)
values (pg_temp.id('etape'), pg_temp.id('awa'), pg_temp.id('menu'), 'composition', 'Boisson', true, 1, 1, 1);
insert into public.choix_composition (id, restaurant_id, etape_id, nom, produit_lie_id)
values (pg_temp.id('choix_soda'), pg_temp.id('awa'), pg_temp.id('etape'), 'Soda', pg_temp.id('soda'));
-- Chloé est serveuse (elle peut mettre en rupture) ; Dan n'a aucun accès.
insert into public.employes (restaurant_id, utilisateur_id, role_id)
select pg_temp.id('awa'), 'cccccccc-0000-0000-0000-000000000003', id from public.roles where code = 'serveur' and systeme;
grant select on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;

set local role authenticated;

-- ---------------------------------------------------------------------------
-- Ruptures
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-000000000004"}';
select throws_ok($$ select public.mettre_en_rupture(pg_temp.id('awa'), 'produit', pg_temp.id('soda'), 'Plus de stock', '1h') $$,
  '42501', null, 'Une personne extérieure ne met rien en rupture');

set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
select lives_ok($$ select public.mettre_en_rupture(pg_temp.id('awa'), 'produit', pg_temp.id('soda'), 'Plus de stock', '1h') $$,
  'La serveuse met le soda en rupture pour 1 heure');
select is((select motif from public.elements_indisponibles(pg_temp.id('awa')) where cible_id = pg_temp.id('soda')),
  'Plus de stock', 'Le soda est indisponible avec sa raison');
select ok((select fin between now() + interval '59 minutes' and now() + interval '61 minutes'
  from public.ruptures_stock where cible_id = pg_temp.id('soda')), 'La rupture finit dans 1 heure');
select is((select motif from public.elements_indisponibles(pg_temp.id('awa')) where cible_id = pg_temp.id('choix_soda')),
  'Produit du menu indisponible', 'Le choix « Soda » du menu devient indisponible');
select is((select motif from public.elements_indisponibles(pg_temp.id('awa')) where cible_id = pg_temp.id('menu')),
  'Plus aucun choix pour « Boisson »', 'Le menu sans boisson disponible devient indisponible (R6.5)');
select is((select count(*)::int from public.elements_indisponibles(pg_temp.id('awa'), now() + interval '2 hours')
  where cible_type = 'produit'), 0, 'Après l''échéance, tout redevient disponible sans intervention');

select lives_ok($$ select public.mettre_en_rupture(pg_temp.id('awa'), 'produit', pg_temp.id('soda'), 'Livraison en retard', 'manuelle') $$,
  'Une nouvelle rupture remplace la précédente');
select is((select count(*)::int from public.ruptures_stock where cible_id = pg_temp.id('soda') and levee_le is null), 1,
  'Une seule rupture active par produit, l''historique est gardé');
select is((select fin from public.ruptures_stock where cible_id = pg_temp.id('soda') and levee_le is null), null,
  'Rupture jusqu''à réactivation manuelle');
select lives_ok($$ select public.lever_rupture((select id from public.ruptures_stock
  where cible_id = pg_temp.id('soda') and levee_le is null)) $$, 'Remise en vente manuelle');
select is((select count(*)::int from public.elements_indisponibles(pg_temp.id('awa')) where cible_id = pg_temp.id('soda')), 0,
  'Le soda est de nouveau disponible');

select lives_ok($$ select public.mettre_en_rupture(pg_temp.id('awa'), 'ingredient', pg_temp.id('oignon'), 'Plus d''oignons', 'journee') $$,
  'Un ingrédient en rupture jusqu''à la fin de la journée');
select is((select motif from public.elements_indisponibles(pg_temp.id('awa')) where cible_id = pg_temp.id('burger')),
  'Ingrédient en rupture : Oignon', 'Le burger qui contient de l''oignon devient indisponible');
select throws_ok($$ select public.mettre_en_rupture(pg_temp.id('awa'), 'produit', pg_temp.id('soda'), 'x', 'personnalisee', null, now() - interval '1 hour') $$,
  '22023', null, 'Une fin dans le passé est refusée');
select throws_ok($$ insert into public.ruptures_stock (restaurant_id, cible_type, cible_id, motif) values (pg_temp.id('awa'), 'produit', pg_temp.id('soda'), 'x') $$,
  '42501', null, 'Les ruptures s''écrivent seulement par les fonctions prévues');

-- ---------------------------------------------------------------------------
-- Horaires et plages de vente (Dakar = UTC)
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
select throws_ok($$ insert into public.horaires_restaurants (restaurant_id, mode, jour_semaine, heure_ouverture, heure_fermeture)
  values (pg_temp.id('awa'), 'sur_place', 1, '11:00', '15:00') $$, '42501', null, 'La serveuse ne change pas les horaires');

set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
-- Lundi 11 h – 15 h et lundi 19 h – 1 h du matin.
insert into public.horaires_restaurants (restaurant_id, mode, jour_semaine, heure_ouverture, heure_fermeture) values
  (pg_temp.id('awa'), 'sur_place', 1, '11:00', '15:00'),
  (pg_temp.id('awa'), 'sur_place', 1, '19:00', '01:00');
select ok(public.restaurant_ouvert(pg_temp.id('awa'), 'sur_place', '2026-12-07 12:00+00'), 'Ouvert lundi à midi');
select ok(not public.restaurant_ouvert(pg_temp.id('awa'), 'sur_place', '2026-12-07 16:00+00'), 'Fermé lundi à 16 h');
select ok(public.restaurant_ouvert(pg_temp.id('awa'), 'sur_place', '2026-12-08 00:30+00'), 'Ouvert mardi à 0 h 30 (plage après minuit)');
insert into public.fermetures_exceptionnelles (restaurant_id, type, debut, fin, motif)
values (pg_temp.id('awa'), 'ferie', '2026-12-07 00:00+00', '2026-12-08 00:00+00', 'Jour férié');
select ok(not public.restaurant_ouvert(pg_temp.id('awa'), 'sur_place', '2026-12-07 12:00+00'), 'Fermé un jour férié');

insert into public.disponibilites_produits (restaurant_id, produit_id, jours_semaine, heure_debut, heure_fin)
values (pg_temp.id('awa'), pg_temp.id('petit_dej'), array[1, 2, 3, 4, 5, 6, 7], '07:00', '11:00');
select is((select motif from public.elements_indisponibles(pg_temp.id('awa'), '2026-12-07 14:00+00')
  where cible_id = pg_temp.id('petit_dej')), 'Hors des heures de vente', 'Le petit-déjeuner ne se vend pas l''après-midi');

-- Une plage existante se modifie sur place, seulement avec la permission sur le catalogue.
set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
update public.disponibilites_produits set heure_fin = '15:00' where produit_id = pg_temp.id('petit_dej');
select is((select heure_fin from public.disponibilites_produits where produit_id = pg_temp.id('petit_dej')), '11:00'::time,
  'La serveuse ne change pas une plage de vente');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
update public.disponibilites_produits set heure_fin = '15:00' where produit_id = pg_temp.id('petit_dej');
select is((select heure_fin from public.disponibilites_produits where produit_id = pg_temp.id('petit_dej')), '15:00'::time,
  'La propriétaire change une plage de vente');
select throws_ok($$ update public.disponibilites_produits set produit_id = pg_temp.id('soda') where produit_id = pg_temp.id('petit_dej') $$,
  '42501', null, 'Une plage ne change pas de produit');
reset role;

select * from finish();
rollback;

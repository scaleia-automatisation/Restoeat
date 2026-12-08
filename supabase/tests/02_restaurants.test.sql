-- Tests du bloc B2 : création de restaurant, isolation entre restaurants, permissions, suspension.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(28);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@test.local', '{"prenom":"Awa"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@test.local', '{"prenom":"Bruno"}'),
  ('cccccccc-0000-0000-0000-000000000003', 'c@test.local', '{"prenom":"Chloé"}'),
  ('dddddddd-0000-0000-0000-000000000004', 'd@test.local', '{"prenom":"Client","type":"client"}');

-- ---------------------------------------------------------------------------
-- Awa crée « Chez Awa », Bruno crée « Le Bistrot »
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","aal":"aal1"}';
select lives_ok($$ select * from public.creer_restaurant('Chez Awa à Dakar', 'Dakar', 'sn', 'xof', 'Africa/Dakar') $$,
  'Un utilisateur peut créer son restaurant');
select is((select slug from public.restaurants), 'chez-awa-a-dakar', 'Le slug est généré sans accents');
select is((select devise from public.restaurants), 'XOF', 'La devise est enregistrée');
select is((select count(*)::int from public.employes), 1, 'Le créateur devient employé du restaurant');
select is((select r.code from public.employes e join public.roles r on r.id = e.role_id), 'proprietaire',
  'Avec le rôle Propriétaire');
select is((select count(*)::int from public.parametres_restaurants), 1, 'Les paramètres par défaut sont créés');
select ok(prive.a_permission((select id from public.restaurants), 'abonnement.gerer'),
  'Le propriétaire a toutes les permissions');
select throws_ok($$ select * from public.creer_restaurant('X', null, 'FR', 'EUR', 'Mars/Olympus') $$,
  '22023', null, 'Un fuseau horaire inconnu est refusé');

set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","aal":"aal1"}';
select lives_ok($$ select * from public.creer_restaurant('Le Bistrot', 'Douala', 'CM', 'XAF', 'Africa/Douala') $$,
  'Un second utilisateur crée son restaurant');
select is((select count(*)::int from public.restaurants), 1, 'Bruno ne voit que son restaurant');
select is((select nom from public.restaurants), 'Le Bistrot', 'Et c''est bien le sien');
select is((select count(*)::int from public.organisations), 1, 'Bruno ne voit que son organisation');
select is((select count(*)::int from public.employes), 1, 'Bruno ne voit pas les employés d''Awa');
select is((select count(*)::int from public.parametres_restaurants), 1, 'Bruno ne voit pas les paramètres d''Awa');

-- Bruno tente de modifier le restaurant d'Awa : aucune ligne touchée.
update public.restaurants set nom = 'Piraté' where slug = 'chez-awa-a-dakar';
reset role;
select is((select nom from public.restaurants where slug = 'chez-awa-a-dakar'), 'Chez Awa à Dakar',
  'Bruno ne peut pas modifier le restaurant d''Awa');
set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","aal":"aal1"}';

-- Le restaurateur choisit sa monnaie dans ses paramètres, parmi les devises prises en charge.
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","aal":"aal1"}';
update public.restaurants set devise = 'MAD';
select is((select devise from public.restaurants where slug = 'chez-awa-a-dakar'), 'MAD',
  'Le propriétaire change la monnaie de son restaurant');
select throws_ok($$ update public.restaurants set devise = 'USD' $$, '23514', null,
  'Une devise non prise en charge est refusée');
update public.restaurants set devise = 'XOF';
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","aal":"aal1"}';
select throws_ok($$ update public.restaurants set statut = 'actif' $$, '42501', null,
  'Le statut d''un restaurant n''est pas modifiable depuis l''espace restaurant');
select throws_ok($$ insert into public.restaurants (organisation_id, nom, slug) values (gen_random_uuid(), 'X', 'x') $$,
  '42501', null, 'Un restaurant ne se crée pas par insertion directe');
select throws_ok(
  $$ insert into public.employes (restaurant_id, utilisateur_id, role_id)
     select r.id, 'bbbbbbbb-0000-0000-0000-000000000002', ro.id
     from public.restaurants r, public.roles ro where ro.code = 'cuisinier' limit 1 $$,
  '42501', null, 'Un utilisateur ne peut pas s''ajouter lui-même à une équipe');
select is(prive.a_permission(
    (select id from public.restaurants where slug = 'chez-awa-a-dakar'), 'commandes.creer'), false,
  'Bruno n''a aucune permission chez Awa');

-- ---------------------------------------------------------------------------
-- Chloé, cuisinière chez Awa
-- ---------------------------------------------------------------------------
reset role;
insert into public.employes (restaurant_id, utilisateur_id, role_id)
select r.id, 'cccccccc-0000-0000-0000-000000000003', ro.id
from public.restaurants r, public.roles ro
where r.slug = 'chez-awa-a-dakar' and ro.code = 'cuisinier' and ro.restaurant_id is null;

set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003","aal":"aal1"}';
select is((select count(*)::int from public.restaurants), 1, 'Chloé voit le restaurant où elle travaille');
select is(prive.a_permission((select id from public.restaurants), 'preparation.valider'), true,
  'Une cuisinière peut valider la préparation');
select is(prive.a_permission((select id from public.restaurants), 'encaissements.enregistrer'), false,
  'Une cuisinière ne peut pas encaisser');
select is((select count(*)::int from public.employes), 1, 'Chloé ne voit que sa propre fiche employé');

-- Un client de la marketplace ne peut pas créer de restaurant.
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-000000000004","aal":"aal1"}';
select throws_ok($$ select * from public.creer_restaurant('Resto client', null, 'FR', 'EUR', 'Europe/Paris') $$,
  '42501', null, 'Un compte client ne peut pas créer de restaurant');

-- ---------------------------------------------------------------------------
-- Suspension : plus aucun accès, mais le restaurant reste listé avec son statut
-- ---------------------------------------------------------------------------
reset role;
update public.restaurants set statut = 'suspendu', motif_suspension = 'Impayé' where slug = 'chez-awa-a-dakar';
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","aal":"aal1"}';
select is((select count(*)::int from public.restaurants), 0, 'Un restaurant suspendu n''est plus accessible');
select results_eq('select statut::text, motif_suspension from public.mes_restaurants()',
  $$ values ('suspendu', 'Impayé') $$,
  'Le propriétaire voit que son restaurant est suspendu, avec le motif');

select * from finish();
rollback;

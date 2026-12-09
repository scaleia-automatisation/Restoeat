-- Tests du bloc B3 : Super Admin, accès support temporaire, paramètres de la plateforme.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(32);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'bruno@test.local', '{"prenom":"Bruno"}'),
  ('eeeeeeee-0000-0000-0000-000000000005', 'admin@test.local', '{"prenom":"Admin"}');
insert into public.utilisateurs_roles (utilisateur_id, role)
values ('eeeeeeee-0000-0000-0000-000000000005', 'super_admin');
-- Session de connexion dont le code de double authentification (e-mail) a été validé.
insert into auth.sessions (id, user_id) values ('eeeeeeee-0000-0000-0000-000000000005', 'eeeeeeee-0000-0000-0000-000000000005');
insert into public.sessions_double_authentification (session_id, utilisateur_id)
values ('eeeeeeee-0000-0000-0000-000000000005', 'eeeeeeee-0000-0000-0000-000000000005');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","aal":"aal1"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;
create temporary table ids as select id as restaurant from public.restaurants;
grant select on ids to authenticated;
set local role authenticated;

-- ---------------------------------------------------------------------------
-- Double authentification obligatoire
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000005","aal":"aal1"}';
select throws_ok($$ select public.admin_statistiques() $$, '42501', null,
  'Sans double authentification, le Super Admin n''a pas accès aux statistiques');
select is((select count(*)::int from public.restaurants), 0,
  'Sans double authentification, le Super Admin ne voit aucun restaurant');
select throws_ok($$ select public.ouvrir_acces_support((select restaurant from ids), 'Assistance client', 'lecture', 30) $$,
  '42501', null, 'Sans double authentification, pas d''accès support');

set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000005","aal":"aal1","session_id":"eeeeeeee-0000-0000-0000-000000000005"}';
select is((public.admin_statistiques() ->> 'restaurants')::int, 1, 'Statistiques : 1 restaurant');
select is((public.admin_statistiques() ->> 'utilisateurs')::int, 3, 'Statistiques : 3 utilisateurs');
select is((select count(*)::int from public.restaurants), 1, 'Le Super Admin voit tous les restaurants');
select is((select count(*)::int from public.admin_utilisateurs()), 3, 'Liste des utilisateurs');
select is((select email from public.admin_utilisateurs('bruno')), 'bruno@test.local',
  'Recherche d''un utilisateur par e-mail');
select is((select roles from public.admin_utilisateurs('admin@')), array['super_admin'],
  'Les rôles sont indiqués');

-- Pas encore d'accès support : aucun droit dans le restaurant.
select is((select count(*)::int from prive.restaurants_accessibles()), 0,
  'Sans accès support, le restaurant n''est pas ouvert au Super Admin');

-- ---------------------------------------------------------------------------
-- Accès support
-- ---------------------------------------------------------------------------
select throws_ok($$ select public.ouvrir_acces_support((select restaurant from ids), 'ok', 'lecture', 30) $$,
  '23514', null, 'Un motif trop court est refusé');
select throws_ok($$ select public.ouvrir_acces_support((select restaurant from ids), 'Assistance client', 'lecture', 500) $$,
  '22023', null, 'Une durée de plus de 2 heures est refusée');

select lives_ok($$ select public.ouvrir_acces_support((select restaurant from ids), 'Assistance client', 'lecture', 30) $$,
  'Le Super Admin ouvre un accès support en lecture');
select is((select count(*)::int from prive.restaurants_accessibles()), 1,
  'Pendant l''accès, le restaurant est accessible');
select is((select count(*)::int from public.parametres_restaurants), 1, 'Il lit les paramètres du restaurant');
select ok(not prive.a_permission((select restaurant from ids), 'parametres.modifier'),
  'En lecture, il ne peut rien modifier');
select is((select count(*)::int from public.journaux_activite
  where action = 'support.acces_ouvert' and acces_support_id is not null), 1,
  'L''ouverture est journalisée avec la référence de l''accès');

select lives_ok($$ select public.ouvrir_acces_support((select restaurant from ids), 'Correction de la carte', 'intervention', 60) $$,
  'Il passe en mode intervention');
select is((select count(*)::int from public.acces_support where revoque_le is null), 1,
  'L''accès précédent est fermé : un seul accès en cours');
select ok(prive.a_permission((select restaurant from ids), 'parametres.modifier'),
  'En intervention, il peut modifier');
select is((select mode::text from public.mon_acces_support((select restaurant from ids))), 'intervention',
  'L''accès en cours est lisible pour le bandeau');

-- Le même compte sans double authentification perd l'accès.
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000005","aal":"aal1"}';
select ok(not prive.a_permission((select restaurant from ids), 'parametres.modifier'),
  'Sans double authentification, l''accès support ne vaut rien');

set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000005","aal":"aal1","session_id":"eeeeeeee-0000-0000-0000-000000000005"}';
select lives_ok($$ select public.fermer_acces_support((select id from public.acces_support where revoque_le is null)) $$,
  'Il met fin à l''accès');
select is((select count(*)::int from prive.restaurants_accessibles()), 0, 'Le restaurant n''est plus ouvert');
select is((select count(*)::int from public.journaux_activite where action = 'support.acces_ferme'), 1,
  'La fermeture est journalisée');

-- Modification des informations d'un restaurant par le Super Admin.
update public.restaurants set raison_sociale = 'Chez Awa SARL';
select is((select raison_sociale from public.restaurants), 'Chez Awa SARL',
  'Le Super Admin modifie les informations d''un restaurant');

-- ---------------------------------------------------------------------------
-- Un utilisateur ordinaire
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","aal":"aal1","session_id":"bbbbbbbb-0000-0000-0000-000000000002"}';
select throws_ok($$ select public.admin_statistiques() $$, '42501', null,
  'Un utilisateur ordinaire n''a pas accès aux statistiques');
select is((select count(*)::int from public.acces_support), 0, 'Ni aux accès support');
select is((select count(*)::int from public.mon_acces_support((select restaurant from ids))), 0,
  'Et n''a aucun accès support en cours');
select is((select array_agg(cle order by cle) from public.parametres_plateforme),
  array['contact_support', 'paiement_manuel'],
  'Il ne lit que les coordonnées publiques (support et paiement)');
update public.parametres_plateforme set valeur = '"pirate"';
reset role;
select is((select valeur from public.parametres_plateforme where cle = 'contact_support') ->> 'nom', 'Eatresto',
  'Il ne peut pas modifier les paramètres de la plateforme');

set local role anon;
select throws_ok($$ select public.admin_utilisateurs() $$, '42501', null,
  'Un visiteur ne peut pas appeler les fonctions d''administration');

select * from finish();
rollback;

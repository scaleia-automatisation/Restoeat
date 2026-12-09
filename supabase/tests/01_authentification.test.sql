-- Tests du bloc B1 : profils, rôles, journal, limitation des tentatives.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(20);

-- Deux comptes : Alice (Super Admin) et Bruno (personnel).
insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-1111-1111-1111-111111111111', 'alice@test.local', '{"prenom":"Alice","nom":"Martin"}'),
  ('22222222-2222-2222-2222-222222222222', 'bruno@test.local', '{"prenom":"Bruno","nom":"Diop","type":"appareil"}');

insert into public.utilisateurs_roles (utilisateur_id, role)
values ('11111111-1111-1111-1111-111111111111', 'super_admin');
-- Session de connexion dont le code de double authentification (e-mail) a été validé.
insert into auth.sessions (id, user_id) values ('11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111');
insert into public.sessions_double_authentification (session_id, utilisateur_id)
values ('11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111');

-- Profil créé automatiquement
select is((select prenom from public.utilisateurs where id = '11111111-1111-1111-1111-111111111111'),
  'Alice', 'Le profil est créé automatiquement à l''inscription');
select is((select type::text from public.utilisateurs where id = '22222222-2222-2222-2222-222222222222'),
  'personnel', 'Le type « appareil » ne peut pas être demandé à l''inscription');

-- ---------------------------------------------------------------------------
-- Visiteur non connecté
-- ---------------------------------------------------------------------------
set local role anon;
select throws_ok('select * from public.utilisateurs', '42501', null,
  'Un visiteur ne peut pas lire les profils');
select throws_ok('select * from public.journaux_activite', '42501', null,
  'Un visiteur ne peut pas lire le journal');
reset role;

-- ---------------------------------------------------------------------------
-- Bruno connecté
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","aal":"aal1"}';

select results_eq('select id from public.utilisateurs',
  $$ values ('22222222-2222-2222-2222-222222222222'::uuid) $$,
  'Un utilisateur ne voit que son propre profil');

update public.utilisateurs set prenom = 'Bruno-Éric' where id = '22222222-2222-2222-2222-222222222222';
select is((select prenom from public.utilisateurs where id = '22222222-2222-2222-2222-222222222222'),
  'Bruno-Éric', 'Un utilisateur peut modifier son prénom');

select throws_ok(
  $$ update public.utilisateurs set type = 'client' where id = '22222222-2222-2222-2222-222222222222' $$,
  '42501', null, 'Un utilisateur ne peut pas changer son type de compte');

select throws_ok(
  $$ update public.utilisateurs set identifiant = 'pirate' where id = '22222222-2222-2222-2222-222222222222' $$,
  '42501', null, 'Un utilisateur ne peut pas choisir son identifiant');

update public.utilisateurs set prenom = 'Pirate' where id = '11111111-1111-1111-1111-111111111111';
reset role;
select is((select prenom from public.utilisateurs where id = '11111111-1111-1111-1111-111111111111'),
  'Alice', 'Un utilisateur ne peut pas modifier le profil d''un autre');
set local role authenticated;
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","aal":"aal1"}';

select throws_ok(
  $$ insert into public.utilisateurs_roles (utilisateur_id, role)
     values ('22222222-2222-2222-2222-222222222222', 'super_admin') $$,
  '42501', null, 'Un utilisateur ne peut pas se donner le rôle Super Admin');

select is_empty('select * from public.utilisateurs_roles',
  'Bruno ne voit aucun rôle (il n''en a pas)');
select is_empty('select * from public.journaux_activite', 'Bruno ne lit pas le journal');
select is(prive.est_super_admin(), false, 'Bruno n''est pas Super Admin');

select throws_ok('select * from public.tentatives_connexion', '42501', null,
  'Les tentatives de connexion ne sont pas lisibles depuis le navigateur');
select throws_ok($$ select public.email_pour_identifiant('bruno') $$, '42501', null,
  'La recherche d''e-mail par identifiant est réservée au serveur');

-- ---------------------------------------------------------------------------
-- Alice : Super Admin sans puis avec double authentification
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","aal":"aal1"}';
select is(prive.est_super_admin(), false,
  'Sans double authentification, le Super Admin n''a pas ses droits');
select is((select count(*)::int from public.utilisateurs), 1,
  'Sans double authentification, le Super Admin ne voit que son profil');

set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","aal":"aal1","session_id":"11111111-1111-1111-1111-111111111111"}';
select is(prive.est_super_admin(), true, 'Avec double authentification, le Super Admin est reconnu');
select is((select count(*)::int from public.utilisateurs), 2,
  'Avec double authentification, le Super Admin voit tous les profils');
reset role;

-- ---------------------------------------------------------------------------
-- Journal en ajout seul, même pour le serveur
-- ---------------------------------------------------------------------------
insert into public.journaux_activite (acteur_type, action) values ('systeme', 'test.ecriture');
select throws_ok($$ delete from public.journaux_activite $$, '42501', null,
  'Le journal ne peut pas être effacé, même côté serveur');

select * from finish();
rollback;

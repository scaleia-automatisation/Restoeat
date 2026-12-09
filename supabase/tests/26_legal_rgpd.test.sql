-- Tests du bloc B25 : CGU, informations légales, demandes RGPD, export, suppression de compte, purge.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(31);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa","cgu_version":"2026-12"}'),
  ('cccccccc-0000-0000-0000-000000000003', 'fatou@test.local', '{"prenom":"Fatou","type":"client","cgu_version":"2026-12"}'),
  ('dddddddd-0000-0000-0000-000000000004', 'ali@test.local', '{"prenom":"Ali"}'),
  ('eeeeeeee-0000-0000-0000-000000000005', 'admin@test.local', '{"prenom":"Admin"}');
insert into public.utilisateurs_roles (utilisateur_id, role)
values ('eeeeeeee-0000-0000-0000-000000000005', 'super_admin');
-- Session de connexion dont le code de double authentification (e-mail) a été validé.
insert into auth.sessions (id, user_id) values ('eeeeeeee-0000-0000-0000-000000000005', 'eeeeeeee-0000-0000-0000-000000000005');
insert into public.sessions_double_authentification (session_id, utilisateur_id)
values ('eeeeeeee-0000-0000-0000-000000000005', 'eeeeeeee-0000-0000-0000-000000000005');

-- 1. CGU acceptées à l'inscription.
select is((select cgu_version from public.utilisateurs where id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  '2026-12', 'La version des CGU acceptée est gardée');
select isnt((select cgu_acceptees_le from public.utilisateurs where id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  null, 'Avec la date d''acceptation');
select is((select cgu_acceptees_le from public.utilisateurs where id = 'dddddddd-0000-0000-0000-000000000004'),
  null, 'Sans case cochée, aucune acceptation enregistrée');

set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-000000000004"}';
select lives_ok($$ select public.accepter_cgu('2026-12') $$, 'Ali accepte les CGU plus tard');
select throws_ok($$ select public.accepter_cgu('n''importe quoi') $$, '22023', 'Version des CGU invalide',
  'Version inconnue refusée');

-- Restaurant d'Awa, avec Ali comme employé et une commande en ligne de Fatou.
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;
create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants;
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant select, insert on ids to anon, authenticated;
grant execute on function pg_temp.id(text) to anon, authenticated;
insert into public.employes (restaurant_id, utilisateur_id, role_id)
  select pg_temp.id('awa'), 'dddddddd-0000-0000-0000-000000000004', id from public.roles where code = 'serveur';
insert into public.clients (restaurant_id, utilisateur_id, prenom, telephone)
  values (pg_temp.id('awa'), 'cccccccc-0000-0000-0000-000000000003', 'Fatou', '+221770000001');
insert into public.commandes (restaurant_id, numero, jour_service, mode, origine, statut, prenom_client,
    telephone_client, email_client, total, total_tva, cle_idempotence, cree_par, client_id)
  select pg_temp.id('awa'), 1, current_date, 'emporter', 'marketplace', 'nouvelle', 'Fatou', '+221770000001',
    'fatou@test.local', 3500, 0, 'rgpd-0001', 'cccccccc-0000-0000-0000-000000000003', id
  from public.clients;

-- 2. Informations légales : lisibles par tous.
set local role anon;
set local request.jwt.claims = '{}';
select is(public.informations_legales() ->> 'raison_sociale', 'Restoeat', 'Les mentions légales sont publiques');
select ok(public.informations_legales() ? 'contact_support', 'Avec le contact du support');

-- 3. Demandes RGPD : dépôt public, limité, suivi par le Super Admin.
select lives_ok($$ select public.deposer_demande_rgpd('acces', 'Quelles données avez-vous ?', 'Moussa@Exemple.sn') $$,
  'Un visiteur dépose une demande');
select throws_ok($$ select public.deposer_demande_rgpd('acces', 'Bonjour', 'pas-un-email') $$, '22023',
  'Adresse e-mail invalide', 'E-mail obligatoire et valide');
select throws_ok($$ select public.deposer_demande_rgpd('vengeance', 'Bonjour', 'a@b.sn') $$, '22023',
  'Type de demande invalide', 'Type inconnu refusé');
select lives_ok($$ select public.deposer_demande_rgpd('opposition', 'Stop', 'moussa@exemple.sn');
  select public.deposer_demande_rgpd('autre', 'Encore', 'moussa@exemple.sn') $$, 'Deux autres demandes');
select throws_ok($$ select public.deposer_demande_rgpd('autre', 'Une de trop', 'moussa@exemple.sn') $$, '54000',
  'Trop de demandes aujourd''hui. Réessayez demain.', 'Au plus 3 demandes par jour');
select throws_ok($$ select count(*) from public.demandes_rgpd $$, '42501', null, 'Un visiteur ne lit pas les demandes');

set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
select lives_ok($$ select public.deposer_demande_rgpd('portabilite', 'Export SVP', 'autre@adresse.sn') $$,
  'Fatou, connectée, dépose une demande');
select is((select email from public.demandes_rgpd), 'fatou@test.local',
  'Connectée : l''e-mail du compte est pris, et Fatou ne voit que sa demande');
select throws_ok($$ select public.admin_traiter_demande_rgpd((select id from public.demandes_rgpd), 'traitee') $$,
  '42501', 'Accès refusé', 'Seul le Super Admin traite les demandes');

set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000005","aal":"aal1","session_id":"eeeeeeee-0000-0000-0000-000000000005"}';
select is((select count(*)::integer from public.demandes_rgpd), 4, 'Le Super Admin voit toutes les demandes');
select throws_ok($$ select public.admin_traiter_demande_rgpd(
    (select id from public.demandes_rgpd where type = 'opposition'), 'refusee') $$,
  '22023', 'Expliquez le motif du refus', 'Un refus est motivé');
select lives_ok($$ select public.admin_traiter_demande_rgpd(
    (select id from public.demandes_rgpd where type = 'portabilite'), 'traitee', 'Export envoyé') $$,
  'Demande traitée');

-- 4. Export de mes données.
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
select is(public.mes_donnees() #>> '{commandes,0,prenom}', 'Fatou', 'L''export contient les commandes de Fatou');
select is(public.mes_donnees() #>> '{demandes_rgpd,0,reponse}', 'Export envoyé', 'Et ses demandes avec la réponse');

-- 5. Suppression de compte.
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select throws_ok($$ select public.supprimer_mon_compte() $$, '55000', null,
  'Awa, propriétaire d''un restaurant actif, ne peut pas supprimer son compte');
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000005","aal":"aal1","session_id":"eeeeeeee-0000-0000-0000-000000000005"}';
select throws_ok($$ select public.supprimer_mon_compte() $$, '42501', null, 'Ni le Super Admin');

set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
select lives_ok($$ select public.supprimer_mon_compte() $$, 'Fatou supprime son compte');
reset role;
select is((select coalesce(prenom_client, '') || coalesce(telephone_client, '') || coalesce(email_client, '')
  || total::text from public.commandes), '3500', 'Coordonnées effacées, montant gardé');
select is((select coalesce(prenom, '') || coalesce(telephone, '') || anonymise_le::date::text from public.clients),
  current_date::text, 'Fiche client anonymisée');

set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-000000000004"}';
select lives_ok($$ select public.supprimer_mon_compte() $$, 'Ali, employé, supprime son compte');
reset role;
select is((select (not actif)::text || ' ' || u.nom || ' ' || (u.supprime_le is not null)::text
  from public.employes e join public.utilisateurs u on u.id = e.utilisateur_id
  where e.utilisateur_id = 'dddddddd-0000-0000-0000-000000000004'),
  'true Compte supprimé true', 'Accès coupé et profil anonymisé');

-- 6. Purge des données dont la durée de conservation est dépassée.
insert into public.tentatives_connexion (cle_empreinte, reussie, cree_le) values
  ('ancienne', false, now() - interval '100 days'), ('recente', false, now());
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-000000000004"}';
select throws_ok($$ select public.admin_purger_donnees() $$, '42501', 'Accès refusé', 'Purge réservée au Super Admin');
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000005","aal":"aal1","session_id":"eeeeeeee-0000-0000-0000-000000000005"}';
select is(public.admin_purger_donnees() ->> 'tentatives_connexion', '1', 'Seules les tentatives de plus de 90 jours partent');
reset role;
select is((select cle_empreinte from public.tentatives_connexion), 'recente', 'La tentative récente reste');

select * from finish();
rollback;

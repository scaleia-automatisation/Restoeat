-- Tests du bloc B5 : invitations, rôles, retrait d'un employé, code PIN, rôles personnalisés.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(57);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'bruno@test.local', '{"prenom":"Bruno"}'),
  ('cccccccc-0000-0000-0000-000000000003', 'chloe@test.local', '{"prenom":"Chloé"}'),
  ('dddddddd-0000-0000-0000-000000000004', 'dan@test.local', '{"prenom":"Dan"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;

create temporary table ids (cle text primary key, valeur text);
insert into ids select 'restaurant', id::text from public.restaurants;
insert into ids select 'role_' || code, id::text from public.roles where systeme;
grant select, insert, update on ids to authenticated;
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur::uuid from ids where cle = cle_cherchee $$;
create function pg_temp.texte(cle_cherchee text) returns text language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant execute on function pg_temp.id(text), pg_temp.texte(text) to authenticated;

set local role authenticated;

-- ---------------------------------------------------------------------------
-- Invitations
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-000000000004"}';
select throws_ok($$ select public.inviter_employe(pg_temp.id('restaurant'), 'x@test.local', pg_temp.id('role_serveur')) $$,
  '42501', null, 'Une personne extérieure ne peut pas inviter');

set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
insert into ids values ('jeton_bruno',
  public.inviter_employe(pg_temp.id('restaurant'), ' Bruno@Test.local ', pg_temp.id('role_responsable')));
select is(char_length(pg_temp.texte('jeton_bruno')), 64, 'L''invitation renvoie un jeton de 64 caractères');
select is((select count(*)::int from public.invitations where email = 'bruno@test.local'), 1,
  'L''adresse est enregistrée en minuscules');
reset role;
select is((select count(*)::int from public.invitations where jeton_empreinte = pg_temp.texte('jeton_bruno')), 0,
  'Le jeton n''est pas stocké en clair');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select throws_ok($$ select jeton_empreinte from public.invitations $$, '42501', null,
  'L''empreinte du jeton n''est pas lisible');
select throws_ok($$ select public.inviter_employe(pg_temp.id('restaurant'), 'pas-une-adresse', pg_temp.id('role_serveur')) $$,
  '22023', null, 'Une adresse invalide est refusée');
select throws_ok($$ select public.inviter_employe(pg_temp.id('restaurant'), 'awa@test.local', pg_temp.id('role_serveur')) $$,
  '23505', null, 'On n''invite pas une personne déjà dans l''équipe');

set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select is((select count(*)::int from public.mes_invitations()), 1, 'Bruno voit son invitation en attente');
select is((select count(*)::int from prive.restaurants_accessibles()), 0, 'Avant d''accepter, Bruno n''a aucun accès');

set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-000000000004"}';
select is((select count(*)::int from public.mes_invitations()), 0, 'Dan ne voit pas l''invitation de Bruno');
select throws_ok($$ select public.accepter_invitation(pg_temp.texte('jeton_bruno')) $$, '42501', null,
  'Le jeton ne marche que pour l''adresse invitée');
select throws_ok($$ select public.accepter_invitation('jeton-invente') $$, 'P0002', null,
  'Un jeton inconnu est refusé');

set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select is(public.accepter_invitation(pg_temp.texte('jeton_bruno')), 'chez-awa',
  'Bruno accepte l''invitation et reçoit l''adresse du restaurant');
select is((select count(*)::int from prive.restaurants_accessibles()), 1, 'Bruno accède au restaurant');
select throws_ok($$ select public.accepter_invitation(pg_temp.texte('jeton_bruno')) $$, 'P0002', null,
  'Une invitation ne sert qu''une fois');
select throws_ok($$ select public.inviter_employe(pg_temp.id('restaurant'), 'x@test.local', pg_temp.id('role_serveur')) $$,
  '42501', null, 'Un responsable ne gère pas l''équipe');

-- Invitation annulée
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select public.inviter_employe(pg_temp.id('restaurant'), 'chloe@test.local', pg_temp.id('role_caissier'));
select lives_ok($$ select public.annuler_invitation((select id from public.invitations where email = 'chloe@test.local')) $$,
  'Awa annule l''invitation de Chloé');
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
select is((select count(*)::int from public.mes_invitations()), 0, 'Une invitation annulée disparaît');
select throws_ok($$ select public.accepter_invitation(null, (select id from public.mes_invitations() limit 1)) $$,
  'P0002', null, 'Une invitation annulée ne peut pas être acceptée');

-- ---------------------------------------------------------------------------
-- Équipe et rangs
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select is((select count(*)::int from public.equipe_restaurant(pg_temp.id('restaurant'))), 2, 'L''équipe compte 2 personnes');
reset role;
insert into ids select 'employe_bruno', id::text from public.employes
  where utilisateur_id = 'bbbbbbbb-0000-0000-0000-000000000002';
insert into ids select 'employe_awa', id::text from public.employes
  where utilisateur_id = 'aaaaaaaa-0000-0000-0000-000000000001';
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-000000000004"}';
select throws_ok($$ select * from public.equipe_restaurant(pg_temp.id('restaurant')) $$, '42501', null,
  'Une personne extérieure ne voit pas l''équipe');

set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select lives_ok($$ select public.changer_role_employe(pg_temp.id('employe_bruno'), pg_temp.id('role_administrateur_restaurant')) $$,
  'Awa nomme Bruno administrateur');
select throws_ok($$ select public.changer_role_employe(pg_temp.id('employe_awa'), pg_temp.id('role_serveur')) $$,
  'P0001', null, 'Le dernier propriétaire ne peut pas perdre son rôle');

set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select throws_ok($$ select public.inviter_employe(pg_temp.id('restaurant'), 'x@test.local', pg_temp.id('role_proprietaire')) $$,
  '42501', null, 'Un administrateur ne donne pas un rôle supérieur au sien');
select throws_ok($$ select public.changer_role_employe(pg_temp.id('employe_awa'), pg_temp.id('role_serveur')) $$,
  '42501', null, 'Un administrateur ne modifie pas le rôle du propriétaire');
select throws_ok($$ select public.retirer_employe(pg_temp.id('employe_awa')) $$,
  '42501', null, 'Un administrateur ne retire pas le propriétaire');

-- ---------------------------------------------------------------------------
-- Code PIN
-- ---------------------------------------------------------------------------
select throws_ok($$ select public.definir_mon_code_pin(pg_temp.id('restaurant'), '12a4') $$, '22023', null,
  'Un code PIN doit être fait de chiffres');
select lives_ok($$ select public.definir_mon_code_pin(pg_temp.id('restaurant'), '4821') $$, 'Bruno choisit son code PIN');
select ok((select pin_defini from public.equipe_restaurant(pg_temp.id('restaurant')) where employe_id = pg_temp.id('employe_bruno')),
  'L''équipe indique que le code PIN est défini');
select is((select pin_defini from public.mes_codes_pin()), true, 'Bruno voit que son code PIN est défini');
select ok(public.verifier_code_pin(pg_temp.id('restaurant'), pg_temp.id('employe_bruno'), '4821'), 'Le bon code est accepté');
select ok(not public.verifier_code_pin(pg_temp.id('restaurant'), pg_temp.id('employe_bruno'), '0000'), 'Un mauvais code est refusé');
select public.verifier_code_pin(pg_temp.id('restaurant'), pg_temp.id('employe_bruno'), '0000') from generate_series(1, 4);
select throws_ok($$ select public.verifier_code_pin(pg_temp.id('restaurant'), pg_temp.id('employe_bruno'), '4821') $$,
  'P0001', null, 'Après 5 erreurs, le code est bloqué');

set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-000000000004"}';
select throws_ok($$ select public.definir_mon_code_pin(pg_temp.id('restaurant'), '1234') $$, '42501', null,
  'Une personne extérieure ne définit pas de code PIN');
select throws_ok($$ select public.verifier_code_pin(pg_temp.id('restaurant'), pg_temp.id('employe_bruno'), '4821') $$,
  '42501', null, 'Une personne extérieure ne teste pas de code PIN');

-- ---------------------------------------------------------------------------
-- Rôles personnalisés et permissions par employé (Premium pendant l'essai)
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select throws_ok($$ select public.enregistrer_role(pg_temp.id('restaurant'), 'Comptable', array['abonnement.gerer']) $$,
  '42501', null, 'On ne donne pas une permission qu''on n''a pas');

set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
insert into ids values ('role_plongeur',
  public.enregistrer_role(pg_temp.id('restaurant'), 'Plongeur', array['catalogue.rupture'])::text);
select is((select count(*)::int from public.roles_permissions where role_id = pg_temp.id('role_plongeur')), 1,
  'Le rôle personnalisé a sa permission');
select lives_ok($$ select public.changer_role_employe(pg_temp.id('employe_bruno'), pg_temp.id('role_plongeur')) $$,
  'Le rôle personnalisé peut être attribué');
select throws_ok($$ select public.supprimer_role(pg_temp.id('role_plongeur')) $$, 'P0001', null,
  'Un rôle encore attribué ne se supprime pas');
select lives_ok($$ select public.definir_permission_employe(pg_temp.id('employe_bruno'), 'statistiques.voir', true) $$,
  'Awa donne une permission en plus à Bruno');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select ok(prive.a_permission(pg_temp.id('restaurant'), 'statistiques.voir'), 'Bruno a la permission ajoutée');

-- Plusieurs permissions en une fois (Bruno est « Plongeur » : catalogue.rupture seulement).
select throws_ok($$ select public.definir_permissions_employe(pg_temp.id('employe_bruno'), array['clients.gerer'], '{}') $$,
  '42501', null, 'Bruno ne peut pas se donner des permissions');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select is(public.definir_permissions_employe(pg_temp.id('employe_bruno'),
  array['clients.gerer', 'horaires.modifier'], array['catalogue.rupture', 'statistiques.voir', 'caisse.cloturer']), 4,
  'Deux ajouts et deux retraits partent ensemble');
select results_eq($$ select permission_code, accordee from public.permissions_employes
    where employe_id = pg_temp.id('employe_bruno') order by permission_code $$,
  $$ values ('catalogue.rupture', false), ('clients.gerer', true), ('horaires.modifier', true) $$,
  'Seules les différences avec le rôle sont gardées');
select is(public.definir_permissions_employe(pg_temp.id('employe_bruno'),
  array['clients.gerer', 'horaires.modifier'], array['catalogue.rupture']), 0,
  'Enregistrer sans rien changer ne fait rien');
select throws_ok($$ select public.definir_permissions_employe(pg_temp.id('employe_bruno'),
    array['statistiques.voir', 'inconnue'], '{}') $$, '22023', null, 'Une permission inconnue est refusée');
select is((select count(*)::int from public.permissions_employes
  where employe_id = pg_temp.id('employe_bruno') and permission_code = 'statistiques.voir'), 0,
  'Après un refus, rien n''est enregistré à moitié');
select public.definir_permissions_employe(pg_temp.id('employe_bruno'),
  array['catalogue.rupture'], array['clients.gerer', 'horaires.modifier']);
select is((select count(*)::int from public.permissions_employes where employe_id = pg_temp.id('employe_bruno')), 0,
  'Revenir aux permissions du rôle efface les différences');

-- Changer de rôle applique toutes ses permissions ; les ajouts individuels restent.
insert into ids values ('role_polyvalent', public.enregistrer_role(pg_temp.id('restaurant'), 'Employé polyvalent',
  array['catalogue.rupture', 'clients.gerer', 'horaires.modifier'])::text);
select public.definir_permissions_employe(pg_temp.id('employe_bruno'),
  array['statistiques.voir', 'clients.gerer'], array['catalogue.rupture']);
select public.changer_role_employe(pg_temp.id('employe_bruno'), pg_temp.id('role_polyvalent'));
select results_eq($$ select permission_code, accordee from public.permissions_employes
    where employe_id = pg_temp.id('employe_bruno') $$, $$ values ('statistiques.voir', true) $$,
  'Le nouveau rôle efface les retraits qui le contredisent et garde l''ajout individuel');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select ok(prive.a_permission(pg_temp.id('restaurant'), 'catalogue.rupture')
    and prive.a_permission(pg_temp.id('restaurant'), 'clients.gerer')
    and prive.a_permission(pg_temp.id('restaurant'), 'horaires.modifier'),
  'Bruno a toutes les permissions de son rôle personnalisé');
-- Une personne à qui une permission a été retirée ne la récupère pas en changeant elle-même de rôle.
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select public.definir_permissions_employe(pg_temp.id('employe_bruno'), array['employes.gerer'], array['clients.gerer']);
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select lives_ok($$ select public.changer_role_employe(pg_temp.id('employe_bruno'), pg_temp.id('role_plongeur')) $$,
  'Bruno, qui gère l''équipe, change son propre rôle');
select lives_ok($$ select public.changer_role_employe(pg_temp.id('employe_bruno'), pg_temp.id('role_polyvalent')) $$,
  'puis revient au rôle précédent');
select ok(not prive.a_permission(pg_temp.id('restaurant'), 'clients.gerer'),
  'La permission retirée par le propriétaire reste retirée');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';

-- En formule Essentiel, plus de rôles personnalisés.
reset role;
insert into public.fonctionnalites_restaurants (restaurant_id, fonctionnalite_code, active)
values (pg_temp.id('restaurant'), 'permissions_personnalisees', false);
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select throws_ok($$ select public.enregistrer_role(pg_temp.id('restaurant'), 'Livreur', array['commandes.creer']) $$,
  'P0001', null, 'Sans Premium, pas de nouveau rôle personnalisé');

-- ---------------------------------------------------------------------------
-- Retrait d'un employé
-- ---------------------------------------------------------------------------
select lives_ok($$ select public.retirer_employe(pg_temp.id('employe_bruno')) $$, 'Awa retire Bruno');
select is((select actif from public.employes where id = pg_temp.id('employe_bruno')), false,
  'Bruno est désactivé mais son historique reste');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select is((select count(*)::int from prive.restaurants_accessibles()), 0, 'Bruno n''a plus accès au restaurant');

select * from finish();
rollback;

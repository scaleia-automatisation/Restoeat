-- Tests du bloc B4 : formules, fonctionnalités, essai, paiements manuels, échéances et suspensions.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(47);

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
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","aal":"aal1"}';
select * from public.creer_restaurant('Le Bistrot', 'Douala', 'CM', 'XAF', 'Africa/Douala');
reset role;
create temporary table ids as
  select (select id from public.restaurants where slug = 'chez-awa') as awa,
         (select id from public.restaurants where slug = 'le-bistrot') as bruno;
grant select on ids to authenticated, anon;

-- ---------------------------------------------------------------------------
-- Formules et essai
-- ---------------------------------------------------------------------------
set local role anon;
select is((select count(*)::int from public.plans_tarifaires), 2, 'Les formules sont publiques');
select results_eq($$ select code, nom from public.plans_tarifaires order by position $$,
  $$ values ('essentielle', 'Essentiel'), ('premium', 'Premium') $$, 'Les formules s''appellent Essentiel et Premium');
select is((select montant_mensuel from public.prix_plans pp join public.plans_tarifaires p on p.id = pp.plan_id
  where p.code = 'essentielle' and devise = 'XOF'), 24900, 'Prix Essentiel en franc CFA');
select is((select montant_mensuel from public.prix_plans pp join public.plans_tarifaires p on p.id = pp.plan_id
  where p.code = 'premium' and devise = 'XOF'), 39900, 'Prix Premium en franc CFA');
select throws_ok($$ select * from public.abonnements $$, '42501', null, 'Un visiteur ne lit aucun abonnement');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","aal":"aal1"}';
select is((select statut::text from public.abonnements), 'essai', 'Un restaurant créé démarre en essai');
select is((select p.code from public.abonnements a join public.plans_tarifaires p on p.id = a.plan_id), 'premium',
  'Sans formule précisée, l''essai est en Premium');
select ok((select periode_fin between now() + interval '6 days' and now() + interval '8 days' from public.abonnements),
  'L''essai dure 7 jours');
select is((select count(*)::int from public.abonnements), 1, 'Awa ne voit que son abonnement');
select ok(prive.fonctionnalite_active((select awa from ids), 'postes_preparation'),
  'En Premium, les postes de préparation sont actifs');
select is(prive.limite_fonctionnalite((select awa from ids), 'ecrans'), null::integer, 'En Premium, écrans illimités');
select is((select count(*)::int from public.mes_fonctionnalites((select awa from ids))), 16,
  'Le restaurant lit ses fonctionnalités');
select is((select count(*)::int from public.mes_fonctionnalites((select bruno from ids))), 0,
  'Mais pas celles d''un autre restaurant');
select throws_ok($$ select public.admin_enregistrer_paiement((select awa from ids), 32732, 'XOF', 'wave', 'W1', 1) $$,
  '42501', null, 'Un restaurateur ne peut pas enregistrer un paiement');
select throws_ok($$ update public.abonnements set statut = 'actif' $$, '42501', null,
  'Un restaurateur ne peut pas modifier son abonnement');

-- ---------------------------------------------------------------------------
-- Super Admin : formule, dérogation, paiement manuel
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000005","aal":"aal1"}';
select throws_ok($$ select public.admin_changer_formule((select awa from ids), 'essentielle') $$,
  '42501', null, 'Sans double authentification, le Super Admin ne change rien');

set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000005","aal":"aal1","session_id":"eeeeeeee-0000-0000-0000-000000000005"}';
select lives_ok($$ select public.admin_changer_formule((select awa from ids), 'essentielle') $$,
  'Le Super Admin passe le restaurant en Essentiel');
select ok(not prive.fonctionnalite_active((select awa from ids), 'postes_preparation'),
  'En Essentiel, les postes de préparation sont verrouillés');
select is(prive.limite_fonctionnalite((select awa from ids), 'ecrans'), 1, 'En Essentiel, 1 écran');
select lives_ok($$ select public.admin_definir_fonctionnalite((select awa from ids), 'postes_preparation', true) $$,
  'Dérogation : activer une fonctionnalité Premium');
select ok(prive.fonctionnalite_active((select awa from ids), 'postes_preparation'), 'La dérogation est appliquée');
select lives_ok($$ select public.admin_definir_fonctionnalite((select awa from ids), 'postes_preparation', null) $$,
  'La dérogation est retirée');
select ok(not prive.fonctionnalite_active((select awa from ids), 'postes_preparation'), 'Retour à la formule');
select throws_ok($$ select public.admin_changer_formule((select awa from ids), 'or') $$, '22023', null,
  'Une formule inconnue est refusée');

select throws_ok($$ select public.admin_enregistrer_paiement((select awa from ids), 32732, 'XOF', 'carte_stripe', null, 1) $$,
  '22023', null, 'Un paiement par carte ne se saisit pas à la main');
select lives_ok($$ select public.admin_enregistrer_paiement((select awa from ids), 65464, 'XOF', 'orange_money', 'OM-123', 2) $$,
  'Le Super Admin enregistre un paiement Orange Money de 2 mois');
select ok((select periode_fin > now() + interval '2 months' from public.abonnements where restaurant_id = (select awa from ids)),
  'La période payée suit la fin de l''essai');
select is((select statut::text from public.abonnements where restaurant_id = (select awa from ids)), 'actif',
  'L''abonnement est actif');
select throws_ok($$ update public.paiements_abonnements set montant = 1 $$, null, null,
  'Un paiement enregistré ne se modifie pas');

-- ---------------------------------------------------------------------------
-- Échéances automatiques : retard, puis suspension après le délai de grâce
-- ---------------------------------------------------------------------------
reset role;
update public.abonnements set periode_fin = now() - interval '2 days', statut = 'actif'
  where restaurant_id = (select bruno from ids);
select is(prive.appliquer_echeances(), 1, 'Une échéance dépassée est traitée');
select is((select statut::text from public.restaurants where id = (select bruno from ids)), 'paiement_en_retard',
  'Pendant le délai de grâce : paiement en retard');
update public.abonnements set periode_fin = now() - interval '10 days' where restaurant_id = (select bruno from ids);
select prive.appliquer_echeances();
select is((select statut::text from public.restaurants where id = (select bruno from ids)), 'suspendu',
  'Après le délai de grâce : suspension automatique');
select is((select count(*)::int from public.historique_suspensions where restaurant_id = (select bruno from ids)), 2,
  'Chaque changement de statut est historisé');

-- Seul un paiement confirmé réactive (R2.6).
set local role authenticated;
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000005","aal":"aal1","session_id":"eeeeeeee-0000-0000-0000-000000000005"}';
select throws_ok($$ select public.admin_changer_statut_restaurant((select bruno from ids), 'suspendu', '') $$,
  '22023', null, 'Suspendre exige un motif');
select lives_ok($$ select public.admin_enregistrer_paiement((select bruno from ids), 32732, 'XAF', 'wave', 'W-9', 1) $$,
  'Le paiement Wave est enregistré');
select is((select statut::text from public.restaurants where id = (select bruno from ids)), 'actif',
  'Le paiement réactive le restaurant suspendu');

-- Paiement Stripe : réservé au serveur, compté une seule fois, avec la formule payée.
select throws_ok($$ select public.stripe_paiement_confirme((select awa from ids), 'in_1', 9990, 'eur', now() + interval '1 month', 'cus_1', 'sub_1', 'premium') $$,
  '42501', null, 'Un utilisateur connecté ne peut pas déclarer un paiement Stripe');
reset role;
select public.stripe_paiement_confirme((select awa from ids), 'in_1', 9990, 'eur', now() + interval '6 months', 'cus_1', 'sub_1', 'premium');
select public.stripe_paiement_confirme((select awa from ids), 'in_1', 9990, 'eur', now() + interval '6 months', 'cus_1', 'sub_1', 'premium');
select is((select count(*)::int from public.paiements_abonnements where stripe_invoice_id = 'in_1'), 1,
  'Une facture Stripe n''est comptée qu''une fois');
select is((select p.code from public.abonnements a join public.plans_tarifaires p on p.id = a.plan_id
  where a.restaurant_id = (select awa from ids)), 'premium', 'La formule payée par carte est appliquée');
select is((select mode_facturation::text from public.abonnements where restaurant_id = (select awa from ids)), 'stripe',
  'L''abonnement passe en facturation Stripe');

-- ---------------------------------------------------------------------------
-- Essai gratuit en Essentiel ou en Premium, au choix à la création
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","aal":"aal1"}';
select throws_ok($$ select * from public.creer_restaurant('Resto Or', 'Douala', 'CM', 'XAF', 'Africa/Douala', 'or') $$,
  '22023', 'Formule inconnue', 'Une formule inconnue est refusée à la création');
select lives_ok($$ select * from public.creer_restaurant('Resto Essentiel', 'Douala', 'CM', 'XAF', 'Africa/Douala', 'essentielle') $$,
  'Un restaurant se crée avec la formule Essentiel');
select lives_ok($$ select * from public.creer_restaurant('Resto Premium', 'Douala', 'CM', 'XAF', 'Africa/Douala', 'premium') $$,
  'Un restaurant se crée avec la formule Premium');
reset role;
select results_eq($$ select r.slug, p.code, a.statut::text, a.periode_fin = now() + interval '7 days'
  from public.abonnements a join public.restaurants r on r.id = a.restaurant_id
  join public.plans_tarifaires p on p.id = a.plan_id
  where r.slug in ('resto-essentiel', 'resto-premium') order by r.slug $$,
  $$ values ('resto-essentiel', 'essentielle', 'essai', true), ('resto-premium', 'premium', 'essai', true) $$,
  'Essentiel et Premium ont chacun 7 jours d''essai gratuit');
select ok(not prive.fonctionnalite_active((select id from public.restaurants where slug = 'resto-essentiel'), 'postes_preparation'),
  'L''essai Essentiel n''ouvre pas les fonctionnalités Premium');
select is((select count(*)::int from public.restaurants where slug = 'resto-or'), 0,
  'Une création refusée ne laisse aucun restaurant');

select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'prive') and p.prosrc ~ '(formule|Passez en) (Pro|Basic|Essentielle)\M'), 0,
  'Aucun message de la base ne garde un ancien nom de formule');

select * from finish();
rollback;

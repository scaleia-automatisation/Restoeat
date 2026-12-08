-- Tests du bloc B12 : regroupement, paiement groupé, clôtures.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(20);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('eeeeeeee-0000-0000-0000-000000000005', 'eric@test.local', '{"prenom":"Éric"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants;
insert into ids values ('burger', gen_random_uuid());
insert into ids select 'especes', id from public.moyens_paiement where code = 'especes';
insert into ids select 'wave', id from public.moyens_paiement where code = 'wave';
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
insert into public.produits (id, restaurant_id, nom, prix, tva_sur_place_pdm) values
  (pg_temp.id('burger'), pg_temp.id('awa'), 'Burger', 3000, 1800);
insert into public.employes (restaurant_id, utilisateur_id, role_id)
select pg_temp.id('awa'), 'eeeeeeee-0000-0000-0000-000000000005', id from public.roles where code = 'caissier' and systeme;
grant select, insert on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;
create function pg_temp.commande(cle text, quantite integer) returns uuid language sql volatile as $$
  select id from public.creer_commande(pg_temp.id('awa'), jsonb_build_object('cle', cle, 'mode', 'sur_place',
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', pg_temp.id('burger'), 'quantite', quantite))))
$$;
grant execute on function pg_temp.commande(text, integer) to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000005"}';
insert into ids values ('c1', pg_temp.commande('commande-01', 3)); -- 9 000, la plus ancienne
insert into ids values ('c2', pg_temp.commande('commande-02', 1)); -- 3 000
insert into ids values ('c3', pg_temp.commande('commande-03', 1)); -- 3 000, déjà payée
select public.enregistrer_encaissement(pg_temp.id('c3'), pg_temp.id('wave'), 3000, 'paye-c3-01');

-- ---------------------------------------------------------------------------
-- Regroupement
-- ---------------------------------------------------------------------------
select throws_ok($$ select public.creer_regroupement(pg_temp.id('awa'), array[pg_temp.id('c1')]) $$,
  '22023', null, 'Il faut au moins deux commandes');
select throws_ok($$ select public.creer_regroupement(pg_temp.id('awa'), array[pg_temp.id('c1'), pg_temp.id('c3')]) $$,
  '22023', null, 'Une commande entièrement payée ne se regroupe pas');
select lives_ok($$ insert into ids values ('g', public.creer_regroupement(pg_temp.id('awa'), array[pg_temp.id('c1'), pg_temp.id('c2')])) $$,
  'Le caissier regroupe deux commandes');
select is((select total from public.regroupements_commandes), 12000, 'Total global : 12 000');
select results_eq($$ select numero, total from public.commandes where id in (pg_temp.id('c1'), pg_temp.id('c2')) order by numero $$,
  $$ values (1, 9000), (2, 3000) $$, 'Les commandes d''origine gardent leur numéro et leur total (R10.2)');

select lives_ok($$ select public.encaisser_regroupement(pg_temp.id('g'), pg_temp.id('wave'), 10000, 'groupe-001') $$,
  'Paiement groupé de 10 000 par Wave');
select results_eq($$ select montant_paye, statut_paiement::text from public.commandes where id in (pg_temp.id('c1'), pg_temp.id('c2')) order by numero $$,
  $$ values (9000, 'payee'::text), (1000, 'partiellement_payee'::text) $$,
  'Réparti de la plus ancienne à la plus récente (R10.4)');
select is((select count(*)::int from public.paiements_commandes pc join public.encaissements e on e.id = pc.encaissement_id
  where e.cle_idempotence = 'groupe-001'), 2, 'Un seul encaissement, réparti sur deux commandes');
select throws_ok($$ select public.encaisser_regroupement(pg_temp.id('g'), pg_temp.id('wave'), 3000, 'groupe-002') $$,
  '22023', 'Le montant dépasse le reste à payer', 'Pas de dépassement');
select lives_ok($$ select public.encaisser_regroupement(pg_temp.id('g'), pg_temp.id('especes'), 5000, 'groupe-003') $$,
  'Le reste en espèces');
select results_eq($$ select montant, rendu from public.encaissements where cle_idempotence = 'groupe-003' $$,
  $$ values (2000, 3000) $$, 'Rendu monnaie sur le paiement groupé');
select is((select statut::text from public.regroupements_commandes), 'solde', 'Le regroupement est soldé');
reset role;
update public.abonnements set plan_id = (select id from public.plans_tarifaires where code = 'essentielle')
where restaurant_id = pg_temp.id('awa');
set local role authenticated;
insert into ids values ('c4', pg_temp.commande('commande-04', 1));
insert into ids values ('c5', pg_temp.commande('commande-05', 1));
select throws_ok($$ select public.creer_regroupement(pg_temp.id('awa'), array[pg_temp.id('c4'), pg_temp.id('c5')]) $$,
  '42501', 'Le regroupement est réservé à la formule Premium', 'Regroupement refusé en Essentielle');

-- ---------------------------------------------------------------------------
-- Clôtures
-- ---------------------------------------------------------------------------
select throws_ok($$ select public.cloturer_journee(pg_temp.id('awa'), public.jour_service(pg_temp.id('awa')) - 1) $$,
  '42501', null, 'Le caissier ne clôture pas');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select ok(public.verifier_chaine_encaissements(pg_temp.id('awa')), 'La chaîne reste intacte avec les paiements groupés');
select throws_ok($$ select public.cloturer_journee(pg_temp.id('awa'), public.jour_service(pg_temp.id('awa'))) $$,
  '22023', 'Seule une journée terminée peut être clôturée', 'La journée en cours ne se clôture pas');
select lives_ok($$ select public.cloturer_journee(pg_temp.id('awa'), '2026-11-30') $$, 'Clôture du 30 novembre');
select results_eq($$ select type::text, periode_debut from public.clotures_caisse order by sequence $$,
  $$ values ('journaliere'::text, '2026-11-30'::date), ('mensuelle', '2026-11-01') $$,
  'Le dernier jour du mois déclenche la clôture mensuelle');
select throws_ok($$ select public.cloturer_journee(pg_temp.id('awa'), '2026-11-30') $$,
  '22023', 'Cette journée est déjà clôturée', 'Une clôture est unique');
reset role;
select results_eq($$ select (t ->> 'encaisse')::int, (t ->> 'chiffre_affaires')::int, jsonb_array_length(t -> 'par_moyen')
  from prive.totaux_periode(pg_temp.id('awa'), public.jour_service(pg_temp.id('awa')), public.jour_service(pg_temp.id('awa'))) t $$,
  $$ values (15000, 21000, 2) $$, 'Totaux du jour : 15 000 encaissés sur 21 000, deux moyens');

select * from finish();
rollback;

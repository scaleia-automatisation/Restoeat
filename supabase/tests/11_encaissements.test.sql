-- Tests du bloc B11 : encaissements, contre-passations, remboursements, remises, tickets.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(31);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('cccccccc-0000-0000-0000-000000000003', 'chloe@test.local', '{"prenom":"Chloé"}'),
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
-- Chloé est serveuse (pas d'encaissement), Éric caissier (pas de correction).
insert into public.employes (restaurant_id, utilisateur_id, role_id)
select pg_temp.id('awa'), 'cccccccc-0000-0000-0000-000000000003', id from public.roles where code = 'serveur' and systeme;
insert into public.employes (restaurant_id, utilisateur_id, role_id)
select pg_temp.id('awa'), 'eeeeeeee-0000-0000-0000-000000000005', id from public.roles where code = 'caissier' and systeme;
grant select, insert on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;

create function pg_temp.commande(cle text, quantite integer) returns uuid language sql volatile as $$
  select id from public.creer_commande(pg_temp.id('awa'), jsonb_build_object('cle', cle, 'mode', 'sur_place',
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', pg_temp.id('burger'), 'quantite', quantite))))
$$;
grant execute on function pg_temp.commande(text, integer) to authenticated;
create function pg_temp.c(cle_cherchee text) returns public.commandes language sql stable as $$
  select * from public.commandes where cle_idempotence = cle_cherchee
$$;
grant execute on function pg_temp.c(text) to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000005"}';
insert into ids values ('c1', pg_temp.commande('commande-01', 3)); -- 9 000

-- ---------------------------------------------------------------------------
-- Encaissements
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
select throws_ok($$ select public.enregistrer_encaissement(pg_temp.id('c1'), pg_temp.id('wave'), 1000, 'encaisse-00') $$,
  '42501', null, 'La serveuse ne peut pas encaisser');

set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000005"}';
select throws_ok($$ select public.enregistrer_encaissement(pg_temp.id('c1'), pg_temp.id('wave'), 9500, 'encaisse-01') $$,
  '22023', 'Le montant dépasse le reste à payer', 'Interdiction d''encaisser plus que le reste (R9.5)');
select lives_ok($$ select public.enregistrer_encaissement(pg_temp.id('c1'), pg_temp.id('wave'), 4000, 'encaisse-02', 'Personne 1', 'WV-123') $$,
  'Wave : 4 000 payés par la personne 1');
select is((pg_temp.c('commande-01')).statut_paiement::text, 'partiellement_payee', 'La commande est partiellement payée');
select lives_ok($$ select public.enregistrer_encaissement(pg_temp.id('c1'), pg_temp.id('wave'), 4000, 'encaisse-02') $$,
  'Le même encaissement renvoyé deux fois…');
select is((pg_temp.c('commande-01')).montant_paye, 4000, '… n''est compté qu''une fois (R8.7)');
select lives_ok($$ select public.enregistrer_encaissement(pg_temp.id('c1'), pg_temp.id('especes'), 10000, 'encaisse-03', 'Personne 2') $$,
  'Espèces : 10 000 reçus pour 5 000 restants');
select results_eq($$ select montant, montant_recu, rendu from public.encaissements where cle_idempotence = 'encaisse-03' $$,
  $$ values (5000, 10000, 5000) $$, 'Seul le reste est encaissé, l''excédent est rendu');
select is((pg_temp.c('commande-01')).statut_paiement::text, 'payee', 'La commande est payée (R9.3)');
select throws_ok($$ select public.enregistrer_encaissement(pg_temp.id('c1'), pg_temp.id('especes'), 100, 'encaisse-04') $$,
  '22023', 'Cette commande est déjà payée', 'Plus rien à encaisser');

-- ---------------------------------------------------------------------------
-- Inaltérabilité et contre-passation
-- ---------------------------------------------------------------------------
select is((select count(*)::int from public.encaissements), 2, 'Deux encaissements enregistrés');
select throws_ok($$ update public.encaissements set montant = 1 $$, '42501', null, 'Un encaissement ne se modifie pas');
select throws_ok($$ delete from public.encaissements $$, '42501', null, 'Un encaissement ne se supprime pas');
select throws_ok($$ select public.annuler_encaissement((select id from public.encaissements where cle_idempotence = 'encaisse-03'), 'Erreur de moyen') $$,
  '42501', null, 'Le caissier ne peut pas annuler un encaissement');

set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select throws_ok($$ select public.annuler_encaissement((select id from public.encaissements where cle_idempotence = 'encaisse-03'), '') $$,
  '22023', 'Indiquez le motif de l''annulation', 'Le motif est obligatoire');
select lives_ok($$ select public.annuler_encaissement((select id from public.encaissements where cle_idempotence = 'encaisse-03'), 'Erreur de moyen') $$,
  'La propriétaire annule l''encaissement en espèces');
select results_eq($$ select montant_paye, statut_paiement::text, corrigee from public.commandes where id = pg_temp.id('c1') $$,
  $$ values (4000, 'partiellement_payee'::text, true) $$, 'Le reste à payer revient, la commande est marquée « Corrigé »');
select is((select montant from public.encaissements where annule_encaissement_id is not null), -5000,
  'La contre-passation est un montant négatif lié à l''original');
select throws_ok($$ select public.annuler_encaissement((select id from public.encaissements where cle_idempotence = 'encaisse-03'), 'Encore') $$,
  '22023', 'Cet encaissement est déjà annulé', 'On n''annule pas deux fois');
select ok(public.verifier_chaine_encaissements(pg_temp.id('awa')), 'La chaîne d''empreintes est intacte');

-- ---------------------------------------------------------------------------
-- Remboursement et remise
-- ---------------------------------------------------------------------------
select throws_ok($$ select public.rembourser_commande(pg_temp.id('c1'), pg_temp.id('wave'), 5000, 'Plat froid') $$,
  '22023', 'Le remboursement dépasse ce qui a été payé', 'On ne rembourse pas plus que payé');
select lives_ok($$ select public.rembourser_commande(pg_temp.id('c1'), pg_temp.id('wave'), 4000, 'Plat froid') $$,
  'Remboursement total des 4 000');
select is((pg_temp.c('commande-01')).statut_paiement::text, 'remboursee', 'La commande est remboursée (R9.8)');

insert into ids values ('c2', pg_temp.commande('commande-02', 2)); -- 6 000
select lives_ok($$ select public.appliquer_remise(pg_temp.id('c2'), 'pourcentage', 1000, 'Client fidèle') $$,
  'Remise de 10 % avec motif');
select results_eq($$ select remise, total_tva from public.commandes where id = pg_temp.id('c2') $$,
  $$ values (600, 824) $$, 'Remise de 600, TVA recalculée sur 5 400');
select lives_ok($$ select public.enregistrer_encaissement(pg_temp.id('c2'), pg_temp.id('wave'), 5400, 'encaisse-05') $$,
  'Les 5 400 restants sont payés');
select is((pg_temp.c('commande-02')).statut_paiement::text, 'payee', 'Payée après remise');

-- ---------------------------------------------------------------------------
-- Tickets
-- ---------------------------------------------------------------------------
select lives_ok($$ select public.emettre_ticket(pg_temp.id('c2')) $$, 'Ticket émis');
select lives_ok($$ select public.emettre_ticket(pg_temp.id('c2')) $$, 'Réimpression');
select results_eq($$ select numero, type::text, (contenu -> 'tva' -> 0 ->> 'tva')::int from public.tickets order by sequence $$,
  $$ values (1, 'ticket'::text, 824), (1, 'duplicata'::text, 824) $$,
  'La réimpression est un DUPLICATA du même numéro, TVA par taux sur le ticket');

select is((select total from public.totaux_caisse_jour(pg_temp.id('awa')) where libelle = 'Wave'), 9400::bigint,
  'Totaux du jour par moyen : Wave 4 000 + 5 400');
select * from finish();
rollback;

-- Modification et suppression d'un encaissement (R9.7), commande seule et groupe.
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

select public.enregistrer_encaissement(pg_temp.id('c1'), pg_temp.id('wave'), 4000, 'encaisse-01', 'Personne 1', 'WV-1');
create function pg_temp.e(cle text) returns uuid language sql stable as $$
  select id from public.encaissements where cle_idempotence = cle $$;
select throws_ok($$ select public.modifier_encaissement(pg_temp.e('encaisse-01'), pg_temp.id('especes'), 5000, 'Erreur', 'modifie-00') $$,
  '42501', null, 'Le caissier ne modifie pas un encaissement');

set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select throws_ok($$ select public.modifier_encaissement(pg_temp.e('encaisse-01'), pg_temp.id('wave'), 9500, 'Erreur', 'modifie-01') $$,
  '22023', 'Le montant dépasse le reste à payer', 'Un montant trop élevé est refusé');
select results_eq($$ select montant_paye, corrigee, (select count(*)::int from public.encaissements) from public.commandes where id = pg_temp.id('c1') $$,
  $$ values (4000, false, 1) $$, 'Refusé : rien n''a bougé, l''ancien encaissement reste');

select lives_ok($$ select public.modifier_encaissement(pg_temp.e('encaisse-01'), pg_temp.id('especes'), 9000, 'Erreur de saisie', 'modifie-02') $$,
  'Wave 4 000 devient Espèces 9 000');
select results_eq($$ select montant_paye, statut_paiement::text, corrigee from public.commandes where id = pg_temp.id('c1') $$,
  $$ values (9000, 'payee'::text, true) $$, 'La commande est payée et marquée « Corrigé »');
select results_eq($$ select payeur, reference_externe from public.encaissements where cle_idempotence = 'modifie-02' $$,
  $$ values ('Personne 1'::text, null::text) $$, 'Le payeur est repris, pas la référence de l''ancien moyen');
select lives_ok($$ select public.modifier_encaissement(pg_temp.e('encaisse-01'), pg_temp.id('especes'), 9000, 'Erreur de saisie', 'modifie-02') $$,
  'Le même envoi répété…');
select is((select count(*)::int from public.encaissements), 3, '… ne corrige qu''une fois');

select lives_ok($$ select public.annuler_encaissement(pg_temp.e('modifie-02'), 'Erreur de saisie') $$, 'Suppression du seul encaissement');
select results_eq($$ select montant_paye, statut_paiement::text, total from public.commandes where id = pg_temp.id('c1') $$,
  $$ values (0, 'non_payee'::text, 9000) $$, 'La commande redevient non payée, avec son montant initial');

-- Paiement groupé.
insert into ids values ('g', public.creer_regroupement(pg_temp.id('awa'), array[pg_temp.id('c1'), pg_temp.id('c2')]));
select public.encaisser_regroupement(pg_temp.id('g'), pg_temp.id('wave'), 12000, 'groupe-001');
select is((select statut::text from public.regroupements_commandes), 'solde', 'Le groupe est soldé');
select lives_ok($$ select public.modifier_encaissement(pg_temp.e('groupe-001'), pg_temp.id('especes'), 10000, 'Erreur de saisie', 'groupe-002') $$,
  'Un paiement groupé soldé se modifie');
select results_eq($$ select montant_paye, statut_paiement::text from public.commandes where id in (pg_temp.id('c1'), pg_temp.id('c2')) order by numero $$,
  $$ values (9000, 'payee'::text), (1000, 'partiellement_payee'::text) $$, 'Le nouveau montant est réparti à nouveau');
select is((select statut::text from public.regroupements_commandes), 'ouvert', 'Le groupe est de nouveau à encaisser');
select lives_ok($$ select public.annuler_encaissement(pg_temp.e('groupe-002'), 'Erreur de saisie') $$, 'Suppression du paiement groupé');
select results_eq($$ select montant_paye, statut_paiement::text from public.commandes where id in (pg_temp.id('c1'), pg_temp.id('c2')) order by numero $$,
  $$ values (0, 'non_payee'::text), (0, 'non_payee'::text) $$, 'Les deux commandes redeviennent non payées');

-- Après un remboursement.
select public.enregistrer_encaissement(pg_temp.id('c2'), pg_temp.id('wave'), 3000, 'encaisse-02');
select public.rembourser_commande(pg_temp.id('c2'), pg_temp.id('wave'), 1000, 'Plat froid');
select throws_ok($$ select public.annuler_encaissement(pg_temp.e('encaisse-02'), 'Erreur de saisie') $$,
  '22023', null, 'Un encaissement déjà remboursé ne se supprime plus');
select is((select montant_paye from public.commandes where id = pg_temp.id('c2')), 3000, 'Le paiement remboursé reste compté');
select is((select total from public.totaux_caisse_jour(pg_temp.id('awa')) where libelle = 'Espèces'), 0::bigint,
  'Les totaux par moyen suivent les corrections');
select ok(public.verifier_chaine_encaissements(pg_temp.id('awa')), 'La chaîne d''empreintes est intacte');

select * from finish();
rollback;

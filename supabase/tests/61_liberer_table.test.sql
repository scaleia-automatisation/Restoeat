-- Libérer une table depuis le plan de salle (R13.6) et libération automatique (R13.7).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(24);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('cccccccc-0000-0000-0000-000000000003', 'chloe@test.local', '{"prenom":"Chloé"}'),
  ('dddddddd-0000-0000-0000-000000000004', 'dan@test.local', '{"prenom":"Dan"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants;
insert into ids values ('burger', gen_random_uuid()), ('double', gen_random_uuid()), ('menu', gen_random_uuid()),
  ('soda', gen_random_uuid()), ('sup', gen_random_uuid()), ('bacon', gen_random_uuid()),
  ('boisson', gen_random_uuid()), ('choix_soda', gen_random_uuid()), ('choix_bissap', gen_random_uuid()),
  ('t1', gen_random_uuid());
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
insert into public.produits (id, restaurant_id, nom, prix, tva_sur_place_pdm, tva_emporter_pdm) values
  (pg_temp.id('burger'), pg_temp.id('awa'), 'Burger', 3000, 1800, 1000),
  (pg_temp.id('menu'), pg_temp.id('awa'), 'Menu', 4000, 1800, 1000),
  (pg_temp.id('soda'), pg_temp.id('awa'), 'Soda', 500, 1800, 1000);
insert into public.variantes_produits (id, restaurant_id, produit_id, nom, prix)
values (pg_temp.id('double'), pg_temp.id('awa'), pg_temp.id('burger'), 'Double', 4200);
insert into public.etapes_composition (id, restaurant_id, produit_id, type, titre, obligatoire, choix_min, choix_max, position) values
  (pg_temp.id('sup'), pg_temp.id('awa'), pg_temp.id('burger'), 'supplements', 'Suppléments', false, 0, null, 1),
  (pg_temp.id('boisson'), pg_temp.id('awa'), pg_temp.id('menu'), 'composition', 'Boisson', true, 1, 1, 1);
insert into public.choix_composition (id, restaurant_id, etape_id, nom, prix_supplement, quantite_max, produit_lie_id) values
  (pg_temp.id('bacon'), pg_temp.id('awa'), pg_temp.id('sup'), 'Bacon', 300, 3, null),
  (pg_temp.id('choix_soda'), pg_temp.id('awa'), pg_temp.id('boisson'), 'Soda', 0, 1, pg_temp.id('soda')),
  (pg_temp.id('choix_bissap'), pg_temp.id('awa'), pg_temp.id('boisson'), 'Bissap', 200, 1, null);
insert into public.tables_restaurant (id, restaurant_id, nom) values (pg_temp.id('t1'), pg_temp.id('awa'), 'T1');
insert into public.employes (restaurant_id, utilisateur_id, role_id)
select pg_temp.id('awa'), 'cccccccc-0000-0000-0000-000000000003', id from public.roles where code = 'serveur' and systeme;
grant select on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;

-- Commande type : 2 burgers doubles avec 2 bacons chacun.
create function pg_temp.commande(cle text, mode text, extra jsonb default '{}') returns jsonb language sql stable as $$
  select jsonb_build_object('cle', cle, 'mode', mode, 'lignes', jsonb_build_array(jsonb_build_object(
    'produit_id', pg_temp.id('burger'), 'variante_id', pg_temp.id('double'), 'quantite', 2, 'prix_unitaire', 1,
    'instructions', 'sans oignon',
    'options', jsonb_build_array(jsonb_build_object('choix_id', pg_temp.id('bacon'), 'quantite', 2))))) || extra
$$;
grant execute on function pg_temp.commande(text, text, jsonb) to authenticated;

set local role authenticated;

set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select public.creer_commande(pg_temp.id('awa'), pg_temp.commande('cle-table-01', 'sur_place', jsonb_build_object('table_id', pg_temp.id('t1'))));
select public.creer_commande(pg_temp.id('awa'), pg_temp.commande('cle-table-02', 'sur_place', jsonb_build_object('table_id', pg_temp.id('t1'))));
select public.creer_commande(pg_temp.id('awa'), pg_temp.commande('cle-sans-table', 'sur_place'));
reset role;
insert into ids select cle_idempotence, id from public.commandes;
set local role authenticated;

select ok((select occupee from public.etat_tables(pg_temp.id('awa')) where nom = 'T1'), 'La table T1 est occupée');

-- Droits
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-000000000004"}';
select throws_ok($$ select public.liberer_table(pg_temp.id('t1'), array[pg_temp.id('cle-table-01'), pg_temp.id('cle-table-02')]) $$,
  'P0002', 'Table introuvable', 'Une personne extérieure ne libère pas la table');
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
select throws_ok($$ select public.liberer_table(pg_temp.id('t1'), array[pg_temp.id('cle-table-01'), pg_temp.id('cle-table-02')]) $$,
  'P0002', 'Table introuvable', 'Sans accès à la rubrique Tables, on ne libère pas la table');
set local role anon;
select throws_ok($$ select public.liberer_table(null, null) $$, '42501', null, 'Fonction fermée aux visiteurs');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';

-- Une commande arrivée après l'affichage bloque tout
select throws_ok($$ select public.liberer_table(pg_temp.id('t1'), array[pg_temp.id('cle-table-01')]) $$,
  '22023', null, 'Une commande que l''employé n''a pas vue n''est pas terminée');
select is((select statut::text from public.commandes where id = pg_temp.id('cle-table-01')), 'nouvelle',
  'Rien n''a changé, même pour la commande vue');

-- Une commande en attente d'acceptation bloque aussi
reset role;
update public.commandes set statut = 'en_attente' where id = pg_temp.id('cle-table-02');
set local role authenticated;
select throws_like($$ select public.liberer_table(pg_temp.id('t1'), array[pg_temp.id('cle-table-01'), pg_temp.id('cle-table-02')]) $$,
  '%est en attente%', 'Une commande en attente doit d''abord être acceptée ou annulée');
reset role;
update public.commandes set statut = 'nouvelle' where id = pg_temp.id('cle-table-02');
set local role authenticated;

-- Libération
select is(public.liberer_table(pg_temp.id('t1'), array[pg_temp.id('cle-table-01'), pg_temp.id('cle-table-02')]), 2,
  'Les deux commandes de la table sont terminées');
select ok(not (select occupee from public.etat_tables(pg_temp.id('awa')) where nom = 'T1'), 'La table T1 est libre');
select is((select count(*)::integer from public.commandes where statut = 'servie' and terminee_le is not null
    and table_id = pg_temp.id('t1')), 2, 'Commandes « Servie », toujours rattachées à la table');
select is((select count(*)::integer from public.commandes where statut = 'servie' and statut_paiement = 'non_payee'), 2,
  'Le paiement ne change pas : elles restent à encaisser');
select is((select statut::text from public.commandes where id = pg_temp.id('cle-sans-table')), 'nouvelle',
  'Les autres commandes ne bougent pas');
select is((select count(*)::integer from public.lignes_commande l join public.commandes c on c.id = l.commande_id
    where c.table_id = pg_temp.id('t1') and l.statut <> 'prete'), 0, 'Leurs lignes sont prêtes');
select is((select count(*)::integer from public.historique_commandes where evenement = 'statut' and ancien = 'nouvelle'
    and nouveau = 'servie'), 2, 'L''historique garde la trace');
select is(public.liberer_table(pg_temp.id('t1'), array[]::uuid[]), 0, 'Libérer une table déjà libre ne fait rien');

-- ---------------------------------------------------------------------------
-- Libération automatique après paiement (R13.7)
-- ---------------------------------------------------------------------------
create function pg_temp.commander(cle text) returns uuid language sql volatile as $$
  select id from public.creer_commande(pg_temp.id('awa'), pg_temp.commande(cle, 'sur_place', jsonb_build_object('table_id', pg_temp.id('t1'))))
$$;
create function pg_temp.payer(commande uuid, montant integer, cle text) returns uuid language sql volatile as $$
  select public.enregistrer_encaissement(commande, (select id from public.moyens_paiement
    where restaurant_id = pg_temp.id('awa') and code = 'wave'), montant, cle)
$$;
create function pg_temp.statut(cle text) returns text language sql stable as $$
  select statut::text from public.commandes where cle_idempotence = cle
$$;
create function pg_temp.occupee() returns boolean language sql stable as $$
  select occupee from public.etat_tables(pg_temp.id('awa')) where nom = 'T1'
$$;

select is((select liberation_auto_tables from public.parametres_restaurants where restaurant_id = pg_temp.id('awa')), false,
  'Réglage désactivé par défaut');
select pg_temp.payer(pg_temp.commander('cle-auto-00'), 9600, 'paie-auto-00');
select is(pg_temp.statut('cle-auto-00'), 'nouvelle', 'Sans le réglage, payer ne libère pas la table');
select public.liberer_table(pg_temp.id('t1'), array(select id from public.commandes where cle_idempotence = 'cle-auto-00'));

update public.parametres_restaurants set liberation_auto_tables = true where restaurant_id = pg_temp.id('awa');
select is((select liberation_auto_tables from public.parametres_restaurants where restaurant_id = pg_temp.id('awa')), true,
  'La propriétaire active le réglage');
select pg_temp.commander('cle-auto-01');
select pg_temp.commander('cle-auto-02');
select pg_temp.payer((select id from public.commandes where cle_idempotence = 'cle-auto-01'), 5000, 'paie-auto-01');
select is(pg_temp.statut('cle-auto-01'), 'nouvelle', 'Un paiement partiel ne libère pas la table');
select pg_temp.payer((select id from public.commandes where cle_idempotence = 'cle-auto-01'), 4600, 'paie-auto-02');
select is(pg_temp.statut('cle-auto-01'), 'servie', 'Payée en totalité : la commande est terminée');
select ok(pg_temp.occupee(), 'La table reste occupée tant qu''une autre commande n''est pas payée');
select pg_temp.payer((select id from public.commandes where cle_idempotence = 'cle-auto-02'), 9600, 'paie-auto-03');
select ok(not pg_temp.occupee(), 'Tout est payé : la table est libre');

-- Encaissée dès la prise de commande : la clé du paiement vient de celle de la commande.
select pg_temp.payer(pg_temp.commander('cle-auto-03'), 9600, 'cle-auto-03-paiement');
select is(pg_temp.statut('cle-auto-03'), 'nouvelle', 'Payée avant d''être préparée : elle reste en cuisine');
select pg_temp.payer((select id from public.creer_commande(pg_temp.id('awa'), pg_temp.commande('cle-auto-04', 'emporter'))), 9600, 'paie-auto-05');
select is(pg_temp.statut('cle-auto-04'), 'nouvelle', 'Une commande à emporter n''est pas concernée');

select * from finish();
rollback;

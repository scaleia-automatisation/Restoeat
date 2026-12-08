-- Tests du bloc B10 : prise de commande, statuts, annulation, journée.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(31);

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

-- ---------------------------------------------------------------------------
-- Création
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-000000000004"}';
select throws_ok($$ select * from public.creer_commande(pg_temp.id('awa'), pg_temp.commande('cle-00000001', 'sur_place')) $$,
  '42501', null, 'Une personne extérieure ne prend pas de commande');

set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
select is((select numero from public.creer_commande(pg_temp.id('awa'), pg_temp.commande('cle-00000001', 'sur_place'))), 1,
  'La serveuse prend la commande n° 1');
select is((select total from public.commandes where cle_idempotence = 'cle-00000001'), 9600,
  'Total recalculé par le serveur : (4 200 + 2 × 300) × 2, le prix envoyé est ignoré');
select is((select total_tva from public.commandes where cle_idempotence = 'cle-00000001'), 1464,
  'TVA comprise dans le prix, taux sur place 18 %');
select results_eq($$ select nom_produit, nom_variante, prix_unitaire, quantite, instructions from public.lignes_commande $$,
  $$ values ('Burger'::text, 'Double'::text, 4800, 2, 'sans oignon'::text) $$, 'Nom, variante et prix sont copiés dans la ligne');
select results_eq($$ select etape_titre, nom_choix, prix_supplement, quantite from public.options_lignes_commande $$,
  $$ values ('Suppléments'::text, 'Bacon'::text, 300, 2) $$, 'Les suppléments sont copiés');
select is((select numero from public.creer_commande(pg_temp.id('awa'), pg_temp.commande('cle-00000001', 'sur_place'))), 1,
  'Un double clic renvoie la même commande');
select is((select count(*)::int from public.commandes), 1, 'Aucune deuxième commande n''est créée (R8.7)');
select is((select statut::text from public.commandes where cle_idempotence = 'cle-00000001'), 'nouvelle',
  'Politique « immédiate » : la commande part en préparation');

select is((select numero from public.creer_commande(pg_temp.id('awa'), pg_temp.commande('cle-00000002', 'emporter'))), 2,
  'La commande suivante porte le n° 2');
select is((select total_tva from public.commandes where cle_idempotence = 'cle-00000002'), 873,
  'À emporter : le taux à emporter (10 %) s''applique');

-- Compositions et disponibilité vérifiées par le serveur.
select throws_ok($$ select * from public.creer_commande(pg_temp.id('awa'), jsonb_build_object('cle', 'cle-00000003', 'mode', 'sur_place',
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', pg_temp.id('menu'), 'quantite', 1)))) $$,
  '22023', '« Boisson » : faites un choix pour Menu', 'Un menu sans sa boisson obligatoire est refusé');
select throws_ok($$ select * from public.creer_commande(pg_temp.id('awa'), jsonb_build_object('cle', 'cle-00000004', 'mode', 'sur_place',
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', pg_temp.id('burger'), 'quantite', 1,
      'options', jsonb_build_array(jsonb_build_object('choix_id', pg_temp.id('bacon'), 'quantite', 4)))))) $$,
  '22023', '« Bacon » : 3 au maximum', 'La quantité maximale d''un supplément est respectée');
select throws_ok($$ select * from public.creer_commande(pg_temp.id('awa'), jsonb_build_object('cle', 'cle-00000005', 'mode', 'sur_place',
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', pg_temp.id('menu'), 'quantite', 1,
      'options', jsonb_build_array(jsonb_build_object('choix_id', pg_temp.id('choix_soda')), jsonb_build_object('choix_id', pg_temp.id('choix_bissap'))))))) $$,
  '22023', '« Boisson » : 1 choix au maximum', 'Le maximum de choix d''une étape est respecté');
select lives_ok($$ select public.mettre_en_rupture(pg_temp.id('awa'), 'produit', pg_temp.id('soda'), 'Plus de stock', '1h') $$,
  'Le soda est mis en rupture');
select throws_ok($$ select * from public.creer_commande(pg_temp.id('awa'), jsonb_build_object('cle', 'cle-00000006', 'mode', 'sur_place',
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', pg_temp.id('menu'), 'quantite', 1,
      'options', jsonb_build_array(jsonb_build_object('choix_id', pg_temp.id('choix_soda'))))))) $$,
  '22023', 'Indisponible : Soda (Menu)', 'Un choix lié à un produit en rupture est refusé');
select lives_ok($$ select * from public.creer_commande(pg_temp.id('awa'), jsonb_build_object('cle', 'cle-00000007', 'mode', 'sur_place',
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', pg_temp.id('menu'), 'quantite', 1,
      'options', jsonb_build_array(jsonb_build_object('choix_id', pg_temp.id('choix_bissap'))))))) $$,
  'Le menu avec Bissap reste commandable');
select is((select total from public.commandes where cle_idempotence = 'cle-00000007'), 4200, 'Menu avec Bissap : 4 000 + 200');

-- Mode, table, programmation, client.
select throws_ok($$ select * from public.creer_commande(pg_temp.id('awa'), pg_temp.commande('cle-00000008', 'livraison')) $$,
  '22023', 'Ce mode de commande n''est pas activé', 'Un mode désactivé est refusé');
select throws_ok($$ select * from public.creer_commande(pg_temp.id('awa'), pg_temp.commande('cle-00000009', 'emporter',
    jsonb_build_object('table_id', pg_temp.id('t1')))) $$,
  '22023', 'La table ou le chevalet ne concerne que le sur place', 'Pas de table pour une commande à emporter');
select throws_ok($$ select * from public.creer_commande(pg_temp.id('awa'), pg_temp.commande('cle-00000010', 'sur_place',
    jsonb_build_object('programmee_pour', now() + interval '2 hours'))) $$,
  '22023', 'Les commandes programmées ne sont pas activées', 'Programmation refusée si le restaurant ne l''a pas activée');
select lives_ok($$ select * from public.creer_commande(pg_temp.id('awa'), pg_temp.commande('cle-00000011', 'sur_place',
    jsonb_build_object('table_id', pg_temp.id('t1'), 'client', jsonb_build_object('prenom', 'Moussa', 'telephone', '+221 77 000 00 00')))) $$,
  'Commande sur place à la table T1 pour Moussa');
select ok((select occupee from public.etat_tables(pg_temp.id('awa')) where nom = 'T1'), 'La table T1 est occupée');
select lives_ok($$ select * from public.creer_commande(pg_temp.id('awa'), pg_temp.commande('cle-00000012', 'emporter',
    jsonb_build_object('client', jsonb_build_object('nom', 'Diop', 'telephone', '+221 77 000 00 00')))) $$,
  'Deuxième commande du même client');
select results_eq($$ select prenom, nom from public.clients $$, $$ values ('Moussa'::text, 'Diop'::text) $$,
  'Le client est retrouvé par son téléphone et complété');

-- ---------------------------------------------------------------------------
-- Statuts et annulation
-- ---------------------------------------------------------------------------
select lives_ok($$ select public.changer_statut_commande((select id from public.commandes where cle_idempotence = 'cle-00000002'), 'prete') $$,
  'La commande à emporter est prête');
select throws_ok($$ select public.changer_statut_commande((select id from public.commandes where cle_idempotence = 'cle-00000002'), 'servie') $$,
  '22023', 'Statut impossible pour ce mode de commande', '« Servie » est réservé au sur place');
select throws_ok($$ select public.annuler_commande((select id from public.commandes where cle_idempotence = 'cle-00000011'), 'Client parti') $$,
  '42501', null, 'La serveuse n''a pas le droit d''annuler');

set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select lives_ok($$ select public.annuler_commande((select id from public.commandes where cle_idempotence = 'cle-00000011'), 'Client parti') $$,
  'La propriétaire annule avec un motif');
select ok(not (select occupee from public.etat_tables(pg_temp.id('awa')) where nom = 'T1'), 'La table T1 est libérée');
select results_eq($$ select commandes, chiffre_affaires, annulees from public.resume_journee(pg_temp.id('awa')) $$,
  $$ values (4, 33000::bigint, 1) $$, 'Le résumé du jour compte 4 commandes valides et 1 annulation');

select * from finish();
rollback;

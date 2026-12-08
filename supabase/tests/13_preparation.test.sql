-- Tests du bloc B13 : postes, tâches par poste, écrans, appareils.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(49);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'kofi@test.local', '{"prenom":"Kofi"}'),
  ('dddddddd-0000-0000-0000-000000000004', 'appareil@appareils.restoeat.local', '{}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
create temporary table codes (cle text primary key, code text);
insert into ids select 'awa', id from public.restaurants;
insert into ids select 'plats', id from public.categories order by position limit 1;
insert into ids values ('burger', gen_random_uuid()), ('menu', gen_random_uuid()), ('soda', gen_random_uuid()),
  ('boisson', gen_random_uuid()), ('choix_soda', gen_random_uuid());
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
insert into public.produits (id, restaurant_id, nom, prix, tva_sur_place_pdm, categorie_id) values
  (pg_temp.id('burger'), pg_temp.id('awa'), 'Burger', 3000, 1800, pg_temp.id('plats')),
  (pg_temp.id('menu'), pg_temp.id('awa'), 'Menu', 4000, 1800, null),
  (pg_temp.id('soda'), pg_temp.id('awa'), 'Soda', 500, 1800, null);
insert into public.etapes_composition (id, restaurant_id, produit_id, type, titre, obligatoire, choix_min, choix_max, position)
values (pg_temp.id('boisson'), pg_temp.id('awa'), pg_temp.id('menu'), 'composition', 'Boisson', true, 1, 1, 1);
insert into public.choix_composition (id, restaurant_id, etape_id, nom, prix_supplement, quantite_max, produit_lie_id)
values (pg_temp.id('choix_soda'), pg_temp.id('awa'), pg_temp.id('boisson'), 'Soda', 0, 1, pg_temp.id('soda'));
insert into public.employes (restaurant_id, utilisateur_id, role_id)
select pg_temp.id('awa'), 'bbbbbbbb-0000-0000-0000-000000000002', id from public.roles where code = 'cuisinier' and systeme;
grant select, insert on ids, codes to authenticated, service_role;
grant execute on function pg_temp.id(text) to authenticated, service_role;

-- 2 burgers + 1 menu avec soda.
create function pg_temp.commande(cle text) returns uuid language sql volatile as $$
  select id from public.creer_commande(pg_temp.id('awa'), jsonb_build_object('cle', cle, 'mode', 'sur_place',
    'lignes', jsonb_build_array(
      jsonb_build_object('produit_id', pg_temp.id('burger'), 'quantite', 2),
      jsonb_build_object('produit_id', pg_temp.id('menu'), 'quantite', 1,
        'options', jsonb_build_array(jsonb_build_object('choix_id', pg_temp.id('choix_soda'), 'quantite', 1))))))
$$;
grant execute on function pg_temp.commande(text) to authenticated;
create function pg_temp.tache(commande text, produit text, poste text) returns uuid language sql stable as $$
  select t.id from public.taches_preparation t join public.lignes_commande l on l.id = t.ligne_id
  where t.commande_id = pg_temp.id(commande) and l.produit_id = pg_temp.id(produit)
    and t.poste_id is not distinct from pg_temp.id(poste)
$$;
grant execute on function pg_temp.tache(text, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Postes et écrans (Premium)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select lives_ok($$
  insert into public.postes_preparation (restaurant_id, nom, couleur, position) values
    (pg_temp.id('awa'), 'Grill', '#dc2626', 1), (pg_temp.id('awa'), 'Bar', '#2563eb', 2) $$,
  'Le propriétaire crée des postes');
insert into ids select case nom when 'Grill' then 'grill' else 'bar' end, id from public.postes_preparation;
select lives_ok($$
  insert into public.produits_postes (restaurant_id, produit_id, poste_id) values
    (pg_temp.id('awa'), pg_temp.id('burger'), pg_temp.id('grill')),
    (pg_temp.id('awa'), pg_temp.id('menu'), pg_temp.id('grill')),
    (pg_temp.id('awa'), pg_temp.id('soda'), pg_temp.id('bar')) $$, 'Un produit va vers un ou plusieurs postes');
select lives_ok($$
  insert into public.ecrans (restaurant_id, nom, type) values
    (pg_temp.id('awa'), 'Cuisine', 'toutes_commandes'), (pg_temp.id('awa'), 'Bar', 'preparation') $$,
  'Écrans créés en Premium');
insert into ids select case nom when 'Cuisine' then 'ecran_cuisine' else 'ecran_bar' end, id from public.ecrans;
select lives_ok($$
  insert into public.affectations_ecrans (restaurant_id, ecran_id, poste_id)
  values (pg_temp.id('awa'), pg_temp.id('ecran_bar'), pg_temp.id('bar')) $$, 'L''écran Bar montre le poste Bar');
select throws_ok($$
  insert into public.affectations_ecrans (restaurant_id, ecran_id, poste_id, categorie_id)
  values (pg_temp.id('awa'), pg_temp.id('ecran_bar'), pg_temp.id('bar'), pg_temp.id('plats')) $$,
  '23514', null, 'Une affectation vise un poste ou une catégorie, pas les deux');

set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select throws_ok($$ insert into public.postes_preparation (restaurant_id, nom) values (pg_temp.id('awa'), 'Four') $$,
  '42501', null, 'Un cuisinier ne crée pas de poste');

-- ---------------------------------------------------------------------------
-- Envoi en cuisine : une tâche par poste (R11.1, R5.7)
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
insert into ids values ('c1', pg_temp.commande('commande-01'));
select is((select count(*)::int from public.taches_preparation where commande_id = pg_temp.id('c1')), 3,
  'Burger au grill, menu au grill et au bar (boisson du menu)');
select is((select quantite from public.taches_preparation where id = pg_temp.tache('c1', 'burger', 'grill')), 2,
  'La tâche reprend la quantité de la ligne');
select is((select categorie_id from public.taches_preparation where id = pg_temp.tache('c1', 'burger', 'grill')),
  pg_temp.id('plats'), 'La tâche garde la catégorie (filtre des écrans)');

set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select is((select count(*)::int from public.taches_preparation), 3, 'Le cuisinier voit les tâches');
select is(jsonb_array_length(public.flux_ecran(pg_temp.id('ecran_cuisine')) -> 'taches'), 3,
  'L''écran « toutes commandes » montre tout');
select is(jsonb_array_length(public.flux_ecran(pg_temp.id('ecran_bar')) -> 'taches'), 1,
  'L''écran Bar ne montre que son poste');
select is(public.flux_ecran(pg_temp.id('ecran_bar')) #>> '{taches,0,produit}', 'Menu',
  'Le flux donne le produit à préparer');

-- ---------------------------------------------------------------------------
-- Validation par quantité (R11.2 à R11.4)
-- ---------------------------------------------------------------------------
select lives_ok($$ select public.valider_tache(pg_temp.tache('c1', 'burger', 'grill'), 1) $$,
  'Valider 1 burger sur 2');
select results_eq($$ select quantite_prete, statut::text from public.taches_preparation
  where id = pg_temp.tache('c1', 'burger', 'grill') $$, $$ values (1, 'en_preparation') $$,
  'Le produit n''est pas prêt tant que toutes les unités ne le sont pas');
select is((select statut::text from public.commandes where id = pg_temp.id('c1')), 'en_preparation',
  'La commande passe en préparation dès qu''une tâche démarre');
select throws_ok($$ select public.valider_tache(pg_temp.tache('c1', 'burger', 'grill'), 2) $$,
  '22023', 'Quantité invalide : 1 restant(s)', 'On ne valide pas plus que le reste');
select lives_ok($$ select public.valider_tache(pg_temp.tache('c1', 'burger', 'grill')) $$, 'Valider le reste');
select lives_ok($$ select public.valider_tache(pg_temp.tache('c1', 'menu', 'grill')) $$, 'Menu prêt au grill');
select is((select statut::text from public.commandes where id = pg_temp.id('c1')), 'en_preparation',
  'Pas prête tant qu''un poste n''a pas fini');
select lives_ok($$ select public.valider_tache(pg_temp.tache('c1', 'menu', 'bar')) $$, 'Boisson prête au bar');
select results_eq($$ select statut::text, prete_le is not null from public.commandes where id = pg_temp.id('c1') $$,
  $$ values ('prete', true) $$, 'Toutes les tâches prêtes : la commande est prête');
select is((select count(*)::int from public.validations_preparation where tache_id = pg_temp.tache('c1', 'burger', 'grill')),
  2, 'Chaque validation est historisée');
select throws_ok($$ select public.valider_tache(pg_temp.tache('c1', 'burger', 'grill')) $$,
  '22023', 'Cette commande n''est plus en préparation', 'Plus de validation après « Prête »');

-- ---------------------------------------------------------------------------
-- Correction et réaffectation (R11.6, R11.7)
-- ---------------------------------------------------------------------------
select throws_ok($$ select public.corriger_tache(pg_temp.tache('c1', 'burger', 'grill'), 1, 'Erreur de bouton') $$,
  '42501', 'Vous n''avez pas le droit de corriger une validation', 'Le cuisinier ne corrige pas');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select throws_ok($$ select public.corriger_tache(pg_temp.tache('c1', 'burger', 'grill'), 1, '') $$,
  '22023', 'Indiquez la raison de la correction', 'Justification obligatoire');
select lives_ok($$ select public.corriger_tache(pg_temp.tache('c1', 'burger', 'grill'), 1, 'Un burger est tombé') $$,
  'Le responsable corrige');
select is((select statut::text from public.commandes where id = pg_temp.id('c1')), 'en_preparation',
  'Après correction, la commande revient en préparation');
select is((select justification from public.validations_preparation where correction), 'Un burger est tombé',
  'La correction est historisée avec sa justification');
select lives_ok($$ select public.reaffecter_tache(pg_temp.tache('c1', 'burger', 'grill'), pg_temp.id('bar')) $$,
  'Réaffecter le burger au bar');
select is((select nouveau from public.historique_commandes where evenement = 'reaffectation'), 'Bar',
  'La réaffectation est historisée');
select throws_ok($$ update public.validations_preparation set quantite = 9 $$,
  '42501', null, 'L''historique des validations est intouchable');

-- Annulation : les tâches disparaissent des écrans.
insert into ids values ('c2', pg_temp.commande('commande-02'));
select public.annuler_commande(pg_temp.id('c2'), 'Client parti');
select is((select count(*)::int from public.taches_preparation where commande_id = pg_temp.id('c2') and statut <> 'annulee'),
  0, 'Commande annulée : tâches annulées');

-- ---------------------------------------------------------------------------
-- Appairage d'un appareil (SECURITY.md §3.3)
-- ---------------------------------------------------------------------------
insert into ids values ('tache_burger', pg_temp.tache('c1', 'burger', 'bar'));
insert into codes values ('cuisine', public.creer_code_appairage(pg_temp.id('ecran_cuisine')));
select matches((select code from codes where cle = 'cuisine'), '^[A-HJ-NP-Z2-9]{8}$', 'Code de 8 caractères lisibles');
select throws_ok($$ select public.utiliser_code_appairage('ABCD2345', 'ip-1') $$,
  '42501', null, 'Seul le serveur utilise un code');

set local role service_role;
select is(public.utiliser_code_appairage(lower((select code from codes where cle = 'cuisine')), 'ip-1') ->> 'ok', 'true',
  'Le code est accepté une fois (majuscules indifférentes)');
select is(public.utiliser_code_appairage((select code from codes where cle = 'cuisine'), 'ip-1') ->> 'message',
  'Code invalide ou expiré.', 'Un code ne sert qu''une fois');
select public.utiliser_code_appairage('ZZZZZZZ' || n, 'ip-2') from generate_series(2, 11) n;
select is(public.utiliser_code_appairage('ZZZZZZZ2', 'ip-2') ->> 'message', 'Trop d''essais. Réessayez dans 15 minutes.',
  'Les essais au hasard sont limités');
insert into ids select 'appareil', appareil_id from public.ecrans where id = pg_temp.id('ecran_cuisine');
select public.lier_compte_appareil(pg_temp.id('appareil'), 'dddddddd-0000-0000-0000-000000000004');

set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-000000000004"}';
select is(public.mon_ecran(), pg_temp.id('ecran_cuisine'), 'L''appareil retrouve son écran');
select is(jsonb_array_length(public.flux_ecran(pg_temp.id('ecran_cuisine')) -> 'taches'), 3,
  'L''appareil lit le flux de son écran');
select throws_ok($$ select public.flux_ecran(pg_temp.id('ecran_bar')) $$, 'P0002', 'Écran introuvable',
  'Mais pas celui d''un autre écran');
select is((select count(*)::int from public.commandes), 0, 'Aucune donnée de gestion pour un appareil');
select lives_ok($$ select public.valider_tache(pg_temp.id('tache_burger'), 1, pg_temp.id('ecran_cuisine')) $$,
  'L''écran appairé valide une tâche qu''il montre');
select throws_ok($$ select public.valider_tache(pg_temp.id('tache_burger'), 1) $$, 'P0002', 'Produit introuvable',
  'Sans son écran, l''appareil ne valide rien');

set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select is(public.revoquer_appareil(pg_temp.id('appareil')), 'dddddddd-0000-0000-0000-000000000004'::uuid,
  'La révocation rend le compte technique à supprimer');
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-000000000004"}';
select throws_ok($$ select public.flux_ecran(pg_temp.id('ecran_cuisine')) $$, 'P0002', 'Écran introuvable',
  'Révocation immédiate');

-- ---------------------------------------------------------------------------
-- Formule Essentielle : 1 écran « toutes commandes », pas de postes
-- ---------------------------------------------------------------------------
reset role;
update public.abonnements set plan_id = (select id from public.plans_tarifaires where code = 'essentielle')
where restaurant_id = pg_temp.id('awa');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select throws_ok($$ insert into public.ecrans (restaurant_id, nom) values (pg_temp.id('awa'), 'Deuxième') $$,
  '42501', 'Votre formule permet 1 écran(s) actif(s). Passez en Premium pour en ajouter.', 'Un seul écran en Essentielle');
select is(public.flux_ecran(pg_temp.id('ecran_bar')) ->> 'bloque', 'Cet écran n''est pas inclus dans votre formule.',
  'L''écran par poste est conservé mais désactivé');
insert into ids values ('c3', pg_temp.commande('commande-03'));
select is((select count(*)::int from public.taches_preparation where commande_id = pg_temp.id('c3') and poste_id is null), 2,
  'Sans postes, chaque ligne va vers l''écran « toutes commandes »');

select * from finish();
rollback;

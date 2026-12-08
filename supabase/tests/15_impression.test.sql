-- Tests du bloc B15 : imprimantes, règles, file d'impression, Print Bridge.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(47);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'kofi@test.local', '{"prenom":"Kofi"}'),
  ('dddddddd-0000-0000-0000-000000000004', 'appareil-pont@appareils.restoeat.local', '{}'),
  ('eeeeeeee-0000-0000-0000-000000000005', 'appareil-pont2@appareils.restoeat.local', '{}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
create temporary table codes (cle text primary key, code text);
insert into ids select 'awa', id from public.restaurants;
insert into ids values ('burger', gen_random_uuid()), ('soda', gen_random_uuid()), ('grill', gen_random_uuid());
insert into ids select 'especes', id from public.moyens_paiement where code = 'especes';
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
insert into public.postes_preparation (id, restaurant_id, nom) values (pg_temp.id('grill'), pg_temp.id('awa'), 'Grill');
insert into public.produits (id, restaurant_id, nom, prix, tva_sur_place_pdm) values
  (pg_temp.id('burger'), pg_temp.id('awa'), 'Burger', 3000, 1800),
  (pg_temp.id('soda'), pg_temp.id('awa'), 'Soda', 500, 1800);
insert into public.produits_postes (restaurant_id, produit_id, poste_id) values
  (pg_temp.id('awa'), pg_temp.id('burger'), pg_temp.id('grill'));
insert into public.employes (restaurant_id, utilisateur_id, role_id)
select pg_temp.id('awa'), 'bbbbbbbb-0000-0000-0000-000000000002', id from public.roles where code = 'cuisinier' and systeme;
grant select, insert on ids, codes to authenticated, service_role;
grant execute on function pg_temp.id(text) to authenticated, service_role;

create function pg_temp.commande(cle text, produits text[]) returns uuid language sql volatile as $$
  select id from public.creer_commande(pg_temp.id('awa'), jsonb_build_object('cle', cle, 'mode', 'sur_place',
    'client', jsonb_build_object('prenom', 'Moussa'),
    'lignes', (select jsonb_agg(jsonb_build_object('produit_id', pg_temp.id(p), 'quantite', 1)) from unnest(produits) p)))
$$;
grant execute on function pg_temp.commande(text, text[]) to authenticated;
create function pg_temp.travaux(commande text, doc text default null) returns integer language sql stable as $$
  select count(*)::int from public.files_impression
  where commande_id = pg_temp.id(commande) and (doc is null or document::text = doc)
$$;
grant execute on function pg_temp.travaux(text, text) to authenticated;

update public.abonnements set plan_id = (select id from public.plans_tarifaires where code = 'essentielle')
where restaurant_id = pg_temp.id('awa');

-- ---------------------------------------------------------------------------
-- Imprimantes et règles selon la formule (R15.1, R15.2)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select lives_ok($$ insert into public.imprimantes (restaurant_id, nom, adresse_ip)
  values (pg_temp.id('awa'), 'Caisse', '192.168.1.50') $$, 'Une imprimante en Essentielle');
insert into ids select 'caisse', id from public.imprimantes where nom = 'Caisse';
select throws_ok($$ insert into public.imprimantes (restaurant_id, nom, adresse_ip)
  values (pg_temp.id('awa'), 'Grill', '192.168.1.51') $$,
  '42501', 'Votre formule permet 1 imprimante(s) active(s). Passez en Premium pour en ajouter.',
  'Pas de deuxième imprimante en Essentielle');
select throws_ok($$ insert into public.regles_impression (restaurant_id, imprimante_id, document, poste_id)
  values (pg_temp.id('awa'), pg_temp.id('caisse'), 'ticket_preparation', pg_temp.id('grill')) $$,
  '42501', 'Les destinations par poste ou par catégorie sont réservées à la formule Premium',
  'Destinations par poste : Premium');
select throws_ok($$ insert into public.imprimantes (restaurant_id, nom, connexion, actif)
  values (pg_temp.id('awa'), 'USB', 'usb', false) $$, '23514', null, 'Une imprimante USB a besoin de son nom Windows');

reset role;
update public.abonnements set plan_id = (select id from public.plans_tarifaires where code = 'premium')
where restaurant_id = pg_temp.id('awa');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select lives_ok($$ insert into public.imprimantes (restaurant_id, nom, adresse_ip)
  values (pg_temp.id('awa'), 'Grill', '192.168.1.51') $$, 'Deuxième imprimante en Premium');
insert into ids select 'imp_grill', id from public.imprimantes where nom = 'Grill';
select lives_ok($$ insert into public.regles_impression (restaurant_id, imprimante_id, document, poste_id, copies)
  values (pg_temp.id('awa'), pg_temp.id('imp_grill'), 'ticket_preparation', pg_temp.id('grill'), 2),
         (pg_temp.id('awa'), pg_temp.id('caisse'), 'ticket_client', null, 1) $$,
  'Bon du grill en 2 exemplaires, ticket client à la caisse');

set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select throws_ok($$ insert into public.imprimantes (restaurant_id, nom, adresse_ip)
  values (pg_temp.id('awa'), 'Pirate', '10.0.0.1') $$, '42501', null, 'Un cuisinier ne gère pas les imprimantes');
select throws_ok($$ select public.imprimer_test(pg_temp.id('caisse')) $$, 'P0002', 'Imprimante introuvable',
  'Ni l''impression de test');

-- ---------------------------------------------------------------------------
-- Travaux automatiques (R15.3, R15.4)
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
insert into ids values ('c1', pg_temp.commande('commande-01', array['burger', 'soda']));
select is(pg_temp.travaux('c1'), 0, 'Mode « affichage » : aucune impression automatique');

reset role;
update public.parametres_restaurants set mode_sortie_commandes = 'impression_et_affichage'
where restaurant_id = pg_temp.id('awa');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
insert into ids values ('c2', pg_temp.commande('commande-02', array['burger', 'soda']));
select is(pg_temp.travaux('c2', 'ticket_preparation'), 2, 'Deux exemplaires du bon du grill');
select is(pg_temp.travaux('c2', 'ticket_client'), 1, 'Un ticket client');
select results_eq($$ select jsonb_array_length(contenu -> 'lignes'), contenu ->> 'poste', contenu #>> '{lignes,0,nom}'
    from public.files_impression where commande_id = pg_temp.id('c2') and document = 'ticket_preparation' limit 1 $$,
  $$ values (1, 'Grill'::text, 'Burger'::text) $$, 'Le bon du grill ne porte que les produits du grill');
select is((select contenu #>> '{lignes,0,prix}' from public.files_impression
    where commande_id = pg_temp.id('c2') and document = 'ticket_preparation' limit 1), null,
  'Pas de prix sur un bon de préparation');
select is((select (contenu ->> 'total')::int from public.files_impression
    where commande_id = pg_temp.id('c2') and document = 'ticket_client'), 3500, 'Le ticket client porte le total');
reset role;
select is(prive.creer_travaux(pg_temp.id('c2'), 'commande_validee'), 0,
  'Jamais deux fois le même document automatique');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
insert into ids values ('c3', pg_temp.commande('commande-03', array['soda']));
select is(pg_temp.travaux('c3', 'ticket_preparation'), 0, 'Pas de bon vide pour un poste sans produit');

-- Ticket client au paiement
insert into public.regles_impression (restaurant_id, imprimante_id, document, declencheur)
values (pg_temp.id('awa'), pg_temp.id('caisse'), 'ticket_client', 'commande_payee');
select public.enregistrer_encaissement(pg_temp.id('c3'), pg_temp.id('especes'), 500, 'encaisse-c3');
select is(pg_temp.travaux('c3', 'ticket_client'), 2, 'Un ticket client de plus une fois la commande payée');

-- ---------------------------------------------------------------------------
-- Appairage du Print Bridge
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select throws_ok($$ select public.creer_code_appairage_pont(pg_temp.id('awa')) $$, '42501', 'Accès refusé',
  'Un cuisinier ne génère pas de code de Bridge');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
insert into codes values ('pont', public.creer_code_appairage_pont(pg_temp.id('awa')));
select throws_ok($$ select public.utiliser_code_appairage((select code from codes where cle = 'pont'), 'ip-1', 'pont_impression') $$,
  '42501', null, 'Seul le serveur utilise un code');
reset role;
set local role service_role;
select is(public.utiliser_code_appairage((select code from codes where cle = 'pont'), 'ip-1') ->> 'message',
  'Code invalide ou expiré.', 'Un code de Bridge ne sert pas à un écran');
reset role;
-- L'échec précédent ne doit pas gêner la suite : on repart d'un compteur vide.
delete from public.echecs_appairage;
set local role service_role;
insert into ids select 'pont', (public.utiliser_code_appairage((select code from codes where cle = 'pont'), 'ip-1',
  'pont_impression') ->> 'appareil')::uuid;
reset role;
select is((select type::text from public.appareils where id = pg_temp.id('pont')), 'pont_impression',
  'Le Bridge est appairé');
select public.lier_compte_appareil(pg_temp.id('pont'), 'dddddddd-0000-0000-0000-000000000004');

-- ---------------------------------------------------------------------------
-- File d'impression côté Bridge (R15.4, R15.5)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-000000000004"}';
select is((select (public.pont_demarrage() ->> 'a_verifier')::int), 0, 'Démarrage : rien à vérifier');
select is(jsonb_array_length(public.pont_travaux() -> 'imprimantes'), 2, 'Le Bridge voit les 2 imprimantes');
select is(jsonb_array_length(public.pont_travaux() -> 'travaux'), 5, 'Et les 5 travaux en attente');
select is((select count(*)::int from public.regles_impression), 0, 'Le Bridge ne lit pas les règles');
insert into ids select 't1', (public.pont_travaux() #>> '{travaux,0,id}')::uuid;
select is(public.reserver_travail(pg_temp.id('t1')) #>> '{contenu,restaurant}', 'Chez Awa',
  'Réservation : le Bridge reçoit le contenu');
select is(public.reserver_travail(pg_temp.id('t1')), null, 'Un travail ne se réserve qu''une fois');
select lives_ok($$ select public.terminer_travail(pg_temp.id('t1'), false, 'Imprimante injoignable') $$,
  'Échec signalé');
select results_eq($$ select f.statut::text, f.tentatives, i.derniere_erreur from public.files_impression f
    join public.imprimantes i on i.id = f.imprimante_id where f.id = pg_temp.id('t1') $$,
  $$ values ('erreur'::text, 1, 'Imprimante injoignable'::text) $$, 'Le travail est en erreur et l''imprimante alerte');
select is(jsonb_array_length(public.pont_travaux() -> 'travaux'), 4, 'Pas de nouvel essai avant 30 secondes');
reset role;
update public.files_impression set maj_le = now() - interval '1 minute' where id = pg_temp.id('t1');
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-000000000004"}';
select is(jsonb_array_length(public.pont_travaux() -> 'travaux'), 5, 'Nouvel essai après 30 secondes');
select public.reserver_travail(pg_temp.id('t1'));
select lives_ok($$ select public.terminer_travail(pg_temp.id('t1'), true) $$, 'Impression réussie');
select results_eq($$ select f.statut::text, i.derniere_erreur is null from public.files_impression f
    join public.imprimantes i on i.id = f.imprimante_id where f.id = pg_temp.id('t1') $$,
  $$ values ('imprime'::text, true) $$, 'Imprimé, l''alerte disparaît');
select throws_ok($$ select public.terminer_travail(pg_temp.id('t1'), true) $$, 'P0002', null,
  'Un travail terminé ne se confirme pas deux fois');
insert into ids select 't2', (public.pont_travaux() #>> '{travaux,0,id}')::uuid;
select public.reserver_travail(pg_temp.id('t2'));
-- Coupure : au redémarrage, le travail réservé passe « à vérifier », il n'est pas réimprimé.
select is((select (public.pont_demarrage() ->> 'a_verifier')::int), 1, 'Redémarrage : 1 travail à vérifier');
select is(jsonb_array_length(public.pont_travaux() -> 'travaux'), 3, 'Il ne repart pas tout seul');
select throws_ok($$ select public.imprimer_test(pg_temp.id('caisse')) $$, 'P0002', null,
  'Le Bridge n''imprime rien de lui-même');

-- ---------------------------------------------------------------------------
-- Impressions manuelles, duplicata, « à vérifier »
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select lives_ok($$ select public.resoudre_travail(pg_temp.id('t2'), false) $$, 'Ticket non sorti : annulé');
select throws_ok($$ select public.resoudre_travail(pg_temp.id('t1'), true) $$, '22023',
  'Rien à résoudre pour cette impression', 'Rien à résoudre sur un ticket imprimé');
insert into ids values ('m1', public.imprimer_document(pg_temp.id('c1'), pg_temp.id('caisse'), 'ticket_client'));
insert into ids values ('m2', public.imprimer_document(pg_temp.id('c1'), pg_temp.id('caisse'), 'ticket_client'));
insert into ids values ('r1', public.reimprimer_travail(pg_temp.id('t1')));
select results_eq($$ select duplicata from public.files_impression where id in (pg_temp.id('m1'), pg_temp.id('m2'))
    order by cree_le, duplicata $$, $$ values (false), (true) $$,
  'Premier ticket à la demande : original ; le suivant porte « DUPLICATA »');
select is((select duplicata from public.files_impression where id = pg_temp.id('r1')), true,
  'Une réimpression est toujours un duplicata');
insert into ids values ('ticket', public.emettre_ticket(pg_temp.id('c3')));
select lives_ok($$ select public.imprimer_ticket_caisse(pg_temp.id('ticket'), pg_temp.id('caisse')) $$,
  'Ticket de caisse envoyé à l''imprimante');
select throws_ok($$ select public.imprimer_ticket_caisse(pg_temp.id('ticket'), pg_temp.id('caisse')) $$, '22023', null,
  'Le même ticket ne repart pas deux fois');
select isnt(public.imprimer_test(pg_temp.id('imp_grill')), null, 'Impression de test');

-- ---------------------------------------------------------------------------
-- Imprimante rattachée, formule inférieure, révocation
-- ---------------------------------------------------------------------------
reset role;
insert into public.appareils (restaurant_id, type, nom, utilisateur_id)
values (pg_temp.id('awa'), 'pont_impression', 'Bridge 2', 'eeeeeeee-0000-0000-0000-000000000005');
update public.imprimantes set pont_id = (select id from public.appareils where nom = 'Bridge 2')
where id = pg_temp.id('imp_grill');
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-000000000004"}';
select is(jsonb_array_length(public.pont_travaux() -> 'imprimantes'), 1,
  'Une imprimante rattachée à un autre Bridge n''est pas pilotée ici');
reset role;
update public.imprimantes set pont_id = null where id = pg_temp.id('imp_grill');
-- Même transaction, même heure de création : on remet l'ordre réel des ajouts.
update public.imprimantes set cree_le = now() + interval '1 minute' where id = pg_temp.id('imp_grill');
update public.abonnements set plan_id = (select id from public.plans_tarifaires where code = 'essentielle')
where restaurant_id = pg_temp.id('awa');
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-000000000004"}';
select is(public.pont_travaux() #>> '{imprimantes,0,nom}', 'Caisse',
  'Retour en Essentielle : seule la première imprimante reste active');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select public.revoquer_appareil(pg_temp.id('pont'));
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-000000000004"}';
select throws_ok($$ select public.pont_travaux() $$, '42501', 'Print Bridge non appairé ou révoqué',
  'Un Bridge révoqué est coupé immédiatement');

select * from finish();
rollback;

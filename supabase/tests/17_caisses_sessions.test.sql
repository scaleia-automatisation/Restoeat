-- Tests du bloc B16b : caisses, sessions par employé, code employé, impayées, responsables, CA.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(34);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'eric@test.local', '{"prenom":"Éric"}'),
  ('cccccccc-0000-0000-0000-000000000003', 'lea@test.local', '{"prenom":"Léa"}');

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
select pg_temp.id('awa'), 'bbbbbbbb-0000-0000-0000-000000000002', id from public.roles where code = 'caissier' and systeme;
insert into public.employes (restaurant_id, utilisateur_id, role_id)
select pg_temp.id('awa'), 'cccccccc-0000-0000-0000-000000000003', id from public.roles where code = 'caissier' and systeme;
insert into ids select 'eric', id from public.employes where utilisateur_id = 'bbbbbbbb-0000-0000-0000-000000000002';
insert into ids select 'lea', id from public.employes where utilisateur_id = 'cccccccc-0000-0000-0000-000000000003';
insert into ids select 'awa_employe', id from public.employes where utilisateur_id = 'aaaaaaaa-0000-0000-0000-000000000001';
grant select, insert on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;

create function pg_temp.commande(cle text) returns uuid language sql volatile as $$
  select id from public.creer_commande(pg_temp.id('awa'), jsonb_build_object('cle', cle, 'mode', 'sur_place',
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', pg_temp.id('burger'), 'quantite', 1))))
$$;
grant execute on function pg_temp.commande(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Code employé attribué par le responsable, unique (R9.12)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select throws_ok($$ select public.attribuer_code_employe(pg_temp.id('lea'), '1111') $$, '42501', null,
  'Un caissier n''attribue pas de code');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select lives_ok($$ select public.attribuer_code_employe(pg_temp.id('eric'), '1234') $$, 'Code 1234 pour Éric');
select lives_ok($$ select public.attribuer_code_employe(pg_temp.id('awa_employe'), '9999') $$, 'Code pour Awa');
select throws_ok($$ select public.attribuer_code_employe(pg_temp.id('lea'), '1234') $$, '22023',
  'Ce code est déjà attribué à un autre employé', 'Deux employés n''ont jamais le même code');
select throws_ok($$ select public.attribuer_code_employe(pg_temp.id('lea'), '12a4') $$, '22023',
  'Le code doit contenir 4 à 6 chiffres', 'Chiffres seulement');
select lives_ok($$ select public.attribuer_code_employe(pg_temp.id('lea'), '5678') $$, 'Code pour Léa');
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
select throws_ok($$ select public.definir_mon_code_pin(pg_temp.id('awa'), '1234') $$, '22023', null,
  'Même en le changeant soi-même, le code reste unique');

-- ---------------------------------------------------------------------------
-- Sans caisse configurée, l'encaissement reste possible (compatibilité B11)
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
insert into ids values ('c0', pg_temp.commande('commande-00'));
select lives_ok($$ select public.enregistrer_encaissement(pg_temp.id('c0'), pg_temp.id('especes'), 3000, 'encaisse-00') $$,
  'Encaissement sans caisse configurée');

-- ---------------------------------------------------------------------------
-- Caisses et sessions (R9.13, R9.14)
-- ---------------------------------------------------------------------------
select throws_ok($$ insert into public.caisses (restaurant_id, nom) values (pg_temp.id('awa'), 'Pirate') $$,
  '42501', null, 'Un caissier ne crée pas de caisse');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
insert into public.caisses (restaurant_id, nom, fond_defaut) values
  (pg_temp.id('awa'), 'Caisse 1', 20000), (pg_temp.id('awa'), 'Caisse 2', 0);
insert into ids select case nom when 'Caisse 1' then 'caisse1' else 'caisse2' end, id from public.caisses;

set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
insert into ids values ('c1', pg_temp.commande('commande-01'));
select throws_ok($$ select public.enregistrer_encaissement(pg_temp.id('c1'), pg_temp.id('especes'), 3000, 'encaisse-01') $$,
  '22023', 'Ouvrez votre caisse avant d''encaisser', 'Caisse ouverte obligatoire pour encaisser');
select is(public.ouvrir_session_caisse(pg_temp.id('caisse1'), 20000, '0000') ->> 'message', 'Code employé incorrect.',
  'Mauvais code : pas d''ouverture');
reset role;
select is((select count(*)::int from public.tentatives_connexion where not reussie), 1, 'L''essai raté est compté');
set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select is(public.ouvrir_session_caisse(pg_temp.id('caisse1'), 20000, '1234') ->> 'ok', 'true',
  'Éric ouvre la caisse 1 avec 20 000 de fond');
insert into ids select 'session_eric', id from public.sessions_caisse where fermee_le is null;
select throws_ok($$ select public.ouvrir_session_caisse(pg_temp.id('caisse2'), 0, '1234') $$, '22023', null,
  'Une seule caisse ouverte par employé');
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
select throws_ok($$ select public.ouvrir_session_caisse(pg_temp.id('caisse1'), 0, '5678') $$, '22023',
  'Cette caisse est déjà ouverte par un autre employé', 'Une caisse = un employé à la fois');

set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select public.enregistrer_encaissement(pg_temp.id('c1'), pg_temp.id('especes'), 3000, 'encaisse-01');
insert into ids values ('c2', pg_temp.commande('commande-02'));
select public.enregistrer_encaissement(pg_temp.id('c2'), pg_temp.id('wave'), 3000, 'encaisse-02');
select is((select session_id from public.encaissements where cle_idempotence = 'encaisse-01'), pg_temp.id('session_eric'),
  'L''encaissement est rattaché à la caisse d''Éric');
select results_eq($$ select libelle, attendu::int from public.etat_session_caisse(pg_temp.id('session_eric'))
    where encaisse <> 0 or code = 'especes' order by libelle $$,
  $$ values ('Espèces'::text, 23000), ('Wave'::text, 3000) $$, 'Attendu : fond + espèces, et Wave');

set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
select throws_ok($$ select * from public.etat_session_caisse(pg_temp.id('session_eric')) $$, '42501', null,
  'Léa ne voit pas la caisse d''Éric');
select is((select count(*)::int from public.sessions_caisse), 0, 'Ni sa session');

set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select throws_ok($$ select public.cloturer_session_caisse(pg_temp.id('session_eric'),
    jsonb_build_object(pg_temp.id('especes')::text, 22500), null, '1234') $$, '22023', null,
  'Chaque moyen doit être compté');
select is(public.cloturer_session_caisse(pg_temp.id('session_eric'),
    (select jsonb_object_agg(moyen_id::text, case code when 'especes' then 22500 when 'wave' then 3000 else 0 end)
     from public.etat_session_caisse(pg_temp.id('session_eric'))),
    'Il manque 500 en espèces', '1234') ->> 'ecart', '-500', 'Clôture : écart de -500 figé');
select results_eq($$ select (etat -> pg_temp.id('especes')::text ->> 'attendu')::int,
    (etat -> pg_temp.id('especes')::text ->> 'compte')::int, commentaire
    from public.sessions_caisse where id = pg_temp.id('session_eric') $$,
  $$ values (23000, 22500, 'Il manque 500 en espèces'::text) $$, 'Attendu, compté et commentaire conservés');
select throws_ok($$ select public.cloturer_session_caisse(pg_temp.id('session_eric'), '{}'::jsonb, null, '1234') $$,
  '22023', 'Cette caisse est déjà clôturée', 'Pas deux clôtures');

-- Léa reprend la caisse 1 avec ses propres accès.
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
select is(public.ouvrir_session_caisse(pg_temp.id('caisse1'), 22500, '5678') ->> 'ok', 'true', 'Léa reprend la caisse 1');
insert into ids values ('c3', pg_temp.commande('commande-03'));
select public.enregistrer_encaissement(pg_temp.id('c3'), pg_temp.id('especes'), 3000, 'encaisse-03');

-- ---------------------------------------------------------------------------
-- Caisse globale du jour (R9.15)
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select throws_ok($$ select public.caisse_globale(pg_temp.id('awa')) $$, '42501', null,
  'Un caissier ne voit pas la caisse globale');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select results_eq($$ select jsonb_array_length(g -> 'sessions'), (g ->> 'total')::int, jsonb_array_length(g -> 'moyens')
    from public.caisse_globale(pg_temp.id('awa')) g $$,
  $$ values (2, 12000, 2) $$, 'Deux sessions, 12 000 encaissés au total, deux moyens');

-- ---------------------------------------------------------------------------
-- Commande impayée clôturée à la main (R9.16)
-- ---------------------------------------------------------------------------
insert into ids values ('c4', pg_temp.commande('commande-04'));
select public.changer_statut_commande(pg_temp.id('c4'), 'en_preparation');
select public.changer_statut_commande(pg_temp.id('c4'), 'prete');
select public.changer_statut_commande(pg_temp.id('c4'), 'servie');
select is(public.cloturer_commande_impayee(pg_temp.id('c4'), 'Client parti', '0000') ->> 'ok', 'false',
  'Code faux : rien ne change');
select is(public.cloturer_commande_impayee(pg_temp.id('c4'), 'Client parti sans payer', '9999') ->> 'ok', 'true',
  'Commande servie non payée clôturée');
select results_eq($$ select statut::text, motif_annulation from public.commandes where id = pg_temp.id('c4') $$,
  $$ values ('annulee'::text, 'Non payée : Client parti sans payer'::text) $$, 'Annulée avec le commentaire');
select is((select par from public.historique_commandes where commande_id = pg_temp.id('c4') and evenement = 'impayee'),
  'aaaaaaaa-0000-0000-0000-000000000001'::uuid, 'On sait qui l''a fait');
select throws_ok($$ select public.cloturer_commande_impayee(pg_temp.id('c1'), '', '9999') $$, '22023', null,
  'Pas pour une commande encaissée');

-- ---------------------------------------------------------------------------
-- Responsables et chiffre d'affaires (R9.17)
-- ---------------------------------------------------------------------------
select throws_ok($$ insert into public.responsables (restaurant_id, prenom) values (pg_temp.id('awa'), 'Moussa') $$,
  '23514', null, 'Un responsable a un e-mail ou un WhatsApp');
select lives_ok($$ insert into public.responsables (restaurant_id, prenom, nom, email, whatsapp)
  values (pg_temp.id('awa'), 'Moussa', 'Diop', 'moussa@test.local', '+221770000000') $$, 'Responsable ajouté');
select results_eq($$ select net::int, tickets from public.chiffre_affaires(pg_temp.id('awa'), 'month',
    public.jour_service(pg_temp.id('awa')), public.jour_service(pg_temp.id('awa'))) $$,
  $$ values (12000, 0) $$, 'CA du mois : 12 000');

select * from finish();
rollback;

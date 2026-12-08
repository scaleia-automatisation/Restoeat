-- Tests du bloc B14 : temps de préparation, temps estimé, mode rush, écrans comptoir et public.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(31);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'kofi@test.local', '{"prenom":"Kofi"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants;
insert into ids values ('burger', gen_random_uuid()), ('soda', gen_random_uuid()), ('frites', gen_random_uuid()),
  ('glace', gen_random_uuid()), ('boissons', gen_random_uuid()), ('grill', gen_random_uuid());
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
insert into public.categories (id, restaurant_id, nom, position, temps_preparation_minutes)
values (pg_temp.id('boissons'), pg_temp.id('awa'), 'Boissons maison', 99, 3);
insert into public.postes_preparation (id, restaurant_id, nom, temps_preparation_minutes)
values (pg_temp.id('grill'), pg_temp.id('awa'), 'Grill', 7);
insert into public.produits (id, restaurant_id, nom, prix, tva_sur_place_pdm, categorie_id, temps_preparation_minutes) values
  (pg_temp.id('burger'), pg_temp.id('awa'), 'Burger', 3000, 1800, null, 12),
  (pg_temp.id('soda'), pg_temp.id('awa'), 'Soda', 500, 1800, pg_temp.id('boissons'), null),
  (pg_temp.id('frites'), pg_temp.id('awa'), 'Frites', 1000, 1800, null, null),
  (pg_temp.id('glace'), pg_temp.id('awa'), 'Glace', 800, 1800, null, null);
insert into public.produits_postes (restaurant_id, produit_id, poste_id) values
  (pg_temp.id('awa'), pg_temp.id('burger'), pg_temp.id('grill')),
  (pg_temp.id('awa'), pg_temp.id('frites'), pg_temp.id('grill'));
update public.modes_commande set temps_preparation_minutes = 5 where restaurant_id = pg_temp.id('awa') and mode = 'sur_place';
insert into public.employes (restaurant_id, utilisateur_id, role_id)
select pg_temp.id('awa'), 'bbbbbbbb-0000-0000-0000-000000000002', id from public.roles where code = 'cuisinier' and systeme;
grant select, insert on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;

create function pg_temp.commande(cle text, produits text[]) returns uuid language sql volatile as $$
  select id from public.creer_commande(pg_temp.id('awa'), jsonb_build_object('cle', cle, 'mode', 'sur_place',
    'client', jsonb_build_object('prenom', 'Moussa', 'nom', 'Diop', 'telephone', '+221 77 000 00 00'),
    'lignes', (select jsonb_agg(jsonb_build_object('produit_id', pg_temp.id(p), 'quantite', 1)) from unnest(produits) p)))
$$;
grant execute on function pg_temp.commande(text, text[]) to authenticated;
create function pg_temp.tache(commande text, produit text) returns uuid language sql stable as $$
  select t.id from public.taches_preparation t join public.lignes_commande l on l.id = t.ligne_id
  where t.commande_id = pg_temp.id(commande) and l.produit_id = pg_temp.id(produit)
$$;
grant execute on function pg_temp.tache(text, text) to authenticated;
create function pg_temp.estime(commande text) returns integer language sql stable as $$
  select temps_estime_minutes from public.commandes where id = pg_temp.id(commande)
$$;
grant execute on function pg_temp.estime(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Temps par niveau (R14.1)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
insert into ids values ('c1', pg_temp.commande('commande-01', array['burger', 'soda', 'frites', 'glace']));
reset role;
select results_eq($$ select prive.temps_tache(pg_temp.tache('c1', p)) from unnest(array['burger', 'soda', 'frites', 'glace']) p $$,
  $$ values (12), (3), (7), (5) $$, 'Produit > catégorie > poste > mode de commande');
update public.parametres_restaurants set temps_preparation_defaut_minutes = 20 where restaurant_id = pg_temp.id('awa');
update public.modes_commande set temps_preparation_minutes = null where restaurant_id = pg_temp.id('awa');
select is(prive.temps_tache(pg_temp.tache('c1', 'glace')), 20, 'Sinon le temps global');
update public.abonnements set plan_id = (select id from public.plans_tarifaires where code = 'essentielle')
where restaurant_id = pg_temp.id('awa');
select is(prive.temps_tache(pg_temp.tache('c1', 'burger')), 20, 'En Essentielle, seul le temps global compte');
update public.abonnements set plan_id = (select id from public.plans_tarifaires where code = 'premium')
where restaurant_id = pg_temp.id('awa');
update public.parametres_restaurants set temps_preparation_defaut_minutes = 15 where restaurant_id = pg_temp.id('awa');
update public.modes_commande set temps_preparation_minutes = 5 where restaurant_id = pg_temp.id('awa') and mode = 'sur_place';

-- ---------------------------------------------------------------------------
-- Temps estimé (R14.3)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select public.annuler_commande(pg_temp.id('c1'), 'Test des temps');
insert into ids values ('c2', pg_temp.commande('commande-02', array['burger', 'soda']));
select is(pg_temp.estime('c2'), 12, 'Le produit le plus long donne le temps estimé');
select public.demarrer_tache(pg_temp.tache('c2', 'burger'));
select is(pg_temp.estime('c2'), 12, 'Démarrer ne change pas une estimation encore juste');
insert into ids values ('c3', pg_temp.commande('commande-03', array['frites']));
select is(pg_temp.estime('c3'), 19, 'Attente du grill occupé (12 min) + frites (7 min)');
insert into ids values ('c4', pg_temp.commande('commande-04', array['soda']));
select is(pg_temp.estime('c4'), 3, 'Un autre poste ne fait pas attendre');

-- ---------------------------------------------------------------------------
-- Mode rush (R14.4)
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select throws_ok($$ select public.demarrer_rush(pg_temp.id('awa'), 30, 5, null) $$,
  '42501', 'Vous n''avez pas le droit de lancer le mode rush', 'Un cuisinier ne lance pas le rush');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select throws_ok($$ select public.demarrer_rush(pg_temp.id('awa'), 30, 5, 10) $$,
  '22023', 'Indiquez une majoration en minutes ou en pourcentage', 'Minutes ou pourcentage, pas les deux');
select throws_ok($$ select public.demarrer_rush(pg_temp.id('awa'), 1, 5, null) $$,
  '22023', 'Durée du rush : entre 5 minutes et 12 heures', 'Durée bornée');
select lives_ok($$ select public.demarrer_rush(pg_temp.id('awa'), 30, 5, null) $$, 'Rush de +5 minutes sur tout');
insert into ids values ('c5', pg_temp.commande('commande-05', array['soda']));
select is(pg_temp.estime('c5'), 8, 'Soda : 3 min + 5 min de rush');
select lives_ok($$ select public.demarrer_rush(pg_temp.id('awa'), 30, null, 100, array[pg_temp.id('boissons')]) $$,
  'Rush de +100 % sur les boissons');
select is((select count(*)::int from public.periodes_rush where fin > now()), 1, 'Un seul rush à la fois');
insert into ids values ('c6', pg_temp.commande('commande-06', array['soda']));
insert into ids values ('c7', pg_temp.commande('commande-07', array['glace']));
select is(pg_temp.estime('c6'), 6, 'Boisson : 3 min + 100 %');
select is(pg_temp.estime('c7'), 5, 'Hors catégorie : pas de majoration');
select lives_ok($$ select public.arreter_rush(pg_temp.id('awa')) $$, 'Arrêter le rush');
select is((select count(*)::int from public.periodes_rush where fin > now()), 0, 'Plus de rush en cours');

-- ---------------------------------------------------------------------------
-- Écrans comptoir et public (R12)
-- ---------------------------------------------------------------------------
select lives_ok($$ insert into public.ecrans (restaurant_id, nom, type, parametres) values
  (pg_temp.id('awa'), 'Comptoir', 'comptoir', '{}'), (pg_temp.id('awa'), 'Public', 'statut_client', '{"dureePrete": 5}') $$,
  'Écrans comptoir et public en Premium');
insert into ids select case type when 'comptoir' then 'comptoir' else 'public' end, id from public.ecrans;
select public.valider_tache(pg_temp.tache('c2', 'burger'));
select public.valider_tache(pg_temp.tache('c2', 'soda'));
select is(jsonb_array_length(public.flux_ecran(pg_temp.id('public')) -> 'commandes'), 6,
  'Écran public : commandes en préparation et prêtes');
select is((select count(*)::int from jsonb_array_elements(public.flux_ecran(pg_temp.id('public')) -> 'commandes') c
  where c ->> 'statut' = 'prete'), 1, 'La commande prête est dans la colonne « Prêtes »');
select is((select count(*)::int from jsonb_array_elements(public.flux_ecran(pg_temp.id('public')) -> 'commandes') c
  where c ?| array['nom', 'nom_client', 'telephone', 'telephone_client', 'total'] or c ->> 'emplacement' is not null), 0,
  'Jamais le nom, le téléphone ni le montant (R12.2)');
select is(public.flux_ecran(pg_temp.id('public')) #>> '{commandes,0,prenom}', 'Moussa', 'Le prénom seulement');

reset role;
update public.commandes set prete_le = now() - interval '6 minutes' where id = pg_temp.id('c2');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select is((select count(*)::int from jsonb_array_elements(public.flux_ecran(pg_temp.id('public')) -> 'commandes') c
  where c ->> 'statut' = 'prete'), 0, 'Disparition automatique après la durée réglée');
select is((select count(*)::int from jsonb_array_elements(public.flux_ecran(pg_temp.id('comptoir')) -> 'commandes') c
  where c ->> 'statut' = 'prete'), 1, 'Le comptoir garde la commande jusqu''à la remise');

select throws_ok($$ select public.remettre_commande(pg_temp.id('c3')) $$, '22023', 'Cette commande n''est pas prête',
  'On ne remet qu''une commande prête');
select lives_ok($$ select public.remettre_commande(pg_temp.id('c2')) $$, 'Remise au client');
select is((select statut::text from public.commandes where id = pg_temp.id('c2')), 'servie', 'Sur place : servie');

reset role;
update public.parametres_restaurants set afficher_temps_estime_client = false where restaurant_id = pg_temp.id('awa');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select is(public.flux_ecran(pg_temp.id('public')) #>> '{commandes,0,estimee_le}', null,
  'Le temps estimé peut être caché au client (R14.5)');

-- Moyennes réelles (R14.2)
select is((select nombre from public.moyennes_preparation(pg_temp.id('awa')) where nom = 'Burger'), 1,
  'Moyenne calculée sur les tâches terminées');

reset role;
update public.abonnements set plan_id = (select id from public.plans_tarifaires where code = 'essentielle')
where restaurant_id = pg_temp.id('awa');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select throws_ok($$ select public.demarrer_rush(pg_temp.id('awa'), 30, 5, null) $$,
  '42501', 'Le mode rush est réservé à la formule Premium', 'Rush en Premium seulement');

select * from finish();
rollback;

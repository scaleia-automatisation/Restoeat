-- Tests du bloc B9 : moyens de paiement, modes de commande, numéros, tables et chevalets.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(28);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'bruno@test.local', '{"prenom":"Bruno"}'),
  ('cccccccc-0000-0000-0000-000000000003', 'chloe@test.local', '{"prenom":"Chloé"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select * from public.creer_restaurant('Bistrot Bruno', 'Lyon', 'FR', 'EUR', 'Europe/Paris');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants where nom = 'Chez Awa';
insert into ids select 'bruno', id from public.restaurants where nom = 'Bistrot Bruno';
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
-- Bruno est en formule Essentiel ; Chloé est serveuse chez Awa.
update public.abonnements set plan_id = (select id from public.plans_tarifaires where code = 'essentielle')
where restaurant_id = pg_temp.id('bruno');
insert into public.employes (restaurant_id, utilisateur_id, role_id)
select pg_temp.id('awa'), 'cccccccc-0000-0000-0000-000000000003', id from public.roles where code = 'serveur' and systeme;
grant select on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Valeurs par défaut
-- ---------------------------------------------------------------------------
select is((select count(*)::int from public.moyens_paiement where restaurant_id = pg_temp.id('awa')), 6,
  'Six moyens de paiement sont créés avec le restaurant');
select ok((select actif from public.moyens_paiement where restaurant_id = pg_temp.id('awa') and code = 'wave'),
  'Wave est actif pour un restaurant en FCFA');
select ok((select not actif from public.moyens_paiement where restaurant_id = pg_temp.id('bruno') and code = 'wave'),
  'Wave est désactivé pour un restaurant en euros');
select ok((select rendu_monnaie from public.moyens_paiement where restaurant_id = pg_temp.id('awa') and code = 'especes')
  and not (select rendu_monnaie from public.moyens_paiement where restaurant_id = pg_temp.id('awa') and code = 'wave'),
  'Seules les espèces permettent le rendu monnaie');
select results_eq($$ select m.mode::text, m.actif from public.modes_commande m where m.restaurant_id = pg_temp.id('awa') order by m.mode $$,
  $$ values ('sur_place', true), ('emporter', true), ('click_collect', false), ('livraison', false) $$,
  'Sur place et à emporter sont actifs par défaut');

-- ---------------------------------------------------------------------------
-- Moyens de paiement
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
select is((select count(*)::int from public.moyens_paiement where restaurant_id = pg_temp.id('awa')), 6,
  'La serveuse voit les moyens de paiement (pour encaisser)');
update public.moyens_paiement set actif = false where restaurant_id = pg_temp.id('awa') and code = 'especes';
select ok((select actif from public.moyens_paiement where restaurant_id = pg_temp.id('awa') and code = 'especes'),
  'La serveuse ne peut pas désactiver un moyen de paiement');

set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select is((select count(*)::int from public.moyens_paiement where restaurant_id = pg_temp.id('awa')), 0,
  'Un autre restaurateur ne voit pas les moyens de paiement d''Awa');

set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
update public.moyens_paiement set actif = false, libelle = 'Carte' where restaurant_id = pg_temp.id('awa') and code = 'carte_bancaire';
select is((select libelle from public.moyens_paiement where restaurant_id = pg_temp.id('awa') and code = 'carte_bancaire' and not actif),
  'Carte', 'La propriétaire renomme et désactive un moyen');
select throws_ok($$ insert into public.moyens_paiement (restaurant_id, code, libelle) values (pg_temp.id('awa'), 'wave', 'Wave 2') $$,
  '42501', null, 'On ne recrée pas un moyen prévu par défaut');
select lives_ok($$ insert into public.moyens_paiement (restaurant_id, code, libelle, position) values (pg_temp.id('awa'), 'autre', 'Free Money', 7) $$,
  'On ajoute un moyen « autre »');
delete from public.moyens_paiement where restaurant_id = pg_temp.id('awa') and code = 'especes';
select is((select count(*)::int from public.moyens_paiement where restaurant_id = pg_temp.id('awa') and code = 'especes'), 1,
  'Un moyen prévu par défaut ne se supprime pas');
select lives_ok($$ select public.ordonner_moyens_paiement(pg_temp.id('awa'),
    array(select id from public.moyens_paiement where restaurant_id = pg_temp.id('awa') order by position desc)) $$,
  'La propriétaire change l''ordre d''affichage');
select is((select code::text from public.moyens_paiement where restaurant_id = pg_temp.id('awa') and position = 1),
  'autre', 'Le dernier moyen passe en premier');

-- ---------------------------------------------------------------------------
-- Modes de commande
-- ---------------------------------------------------------------------------
update public.modes_commande set actif = true, delai_minimum_minutes = 20
where restaurant_id = pg_temp.id('awa') and mode = 'click_collect';
select ok((select actif and delai_minimum_minutes = 20 from public.modes_commande
  where restaurant_id = pg_temp.id('awa') and mode = 'click_collect'), 'Le click & collect est activé avec un délai');
select lives_ok($$ update public.modes_commande set actif = true, frais_livraison = 1000
  where restaurant_id = pg_temp.id('awa') and mode = 'livraison' $$, 'La livraison s''active en Premium');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select lives_ok($$ update public.modes_commande set actif = true where restaurant_id = pg_temp.id('bruno') and mode = 'livraison' $$,
  'La livraison est incluse aussi en Essentiel');

-- ---------------------------------------------------------------------------
-- Tables et chevalets
-- ---------------------------------------------------------------------------
select throws_ok($$ insert into public.tables_restaurant (restaurant_id, nom) values (pg_temp.id('bruno'), 'T1') $$,
  '42501', null, 'Les tables sont refusées en Essentiel');
select throws_ok($$ insert into public.chevalets (restaurant_id, numero) values (pg_temp.id('bruno'), 1) $$,
  '42501', null, 'Les chevalets sont refusés en Essentiel');

set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select lives_ok($$ insert into public.tables_restaurant (restaurant_id, nom, places, zone) values
  (pg_temp.id('awa'), 'T1', 4, 'Terrasse'), (pg_temp.id('awa'), 'T2', 2, null) $$, 'Awa crée deux tables en Premium');
select throws_ok($$ insert into public.tables_restaurant (restaurant_id, nom) values (pg_temp.id('awa'), ' t1 ') $$,
  '23505', null, 'Deux tables ne portent pas le même nom');
select lives_ok($$ insert into public.chevalets (restaurant_id, numero) select pg_temp.id('awa'), n from generate_series(1, 3) n $$,
  'Awa crée trois chevalets');
select ok((select count(distinct qr_jeton) = 3 and min(length(qr_jeton)) = 32 from public.chevalets
  where restaurant_id = pg_temp.id('awa')), 'Chaque chevalet a son propre jeton de QR code');
select results_eq($$ select nom, occupee from public.etat_tables(pg_temp.id('awa')) $$,
  $$ values ('T2'::text, false), ('T1', false) $$, 'Le plan liste les tables actives');

-- ---------------------------------------------------------------------------
-- Numéros de commande par journée de service
-- ---------------------------------------------------------------------------
reset role;
select is((select numero from prive.prochain_numero_commande(pg_temp.id('awa'), '2030-01-10 12:00+00')), 1,
  'Le premier numéro du jour est 1');
select is((select numero from prive.prochain_numero_commande(pg_temp.id('awa'), '2030-01-10 23:59+00')), 2,
  'À 23 h 59, la commande compte encore pour ce jour');
select is((select numero from prive.prochain_numero_commande(pg_temp.id('awa'), '2030-01-11 00:19+00')), 1,
  'À 0 h 19, c''est le nouveau jour : la numérotation repart à 1');
update public.restaurants set heure_debut_journee = '04:00' where id = pg_temp.id('awa');
select is(public.jour_service(pg_temp.id('awa'), '2030-01-11 01:30+00'), '2030-01-10'::date,
  'Un restaurant qui ferme tard peut faire commencer sa journée à 4 h');

select * from finish();
rollback;

-- Tests du bloc B21 : fichier clients (recherche, fiche, consentement, anonymisation) et statistiques.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(24);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'bruno@test.local', '{"prenom":"Bruno"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000002"}';
select * from public.creer_restaurant('Chez Bruno', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants where slug = 'chez-awa';
insert into ids select 'bruno', id from public.restaurants where slug = 'chez-bruno';
insert into ids values ('thieb', gen_random_uuid()), ('bissap', gen_random_uuid());
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant select on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;
insert into public.produits (id, restaurant_id, nom, prix) values
  (pg_temp.id('thieb'), pg_temp.id('awa'), 'Thiéboudienne', 3500),
  (pg_temp.id('bissap'), pg_temp.id('awa'), 'Bissap', 1000);

create function pg_temp.commande(cle text, prenom text, telephone text, quantite integer)
  returns jsonb language sql volatile as $$
  select to_jsonb(c) from public.creer_commande(pg_temp.id('awa'), jsonb_build_object('cle', cle, 'mode', 'emporter',
    'client', jsonb_build_object('prenom', prenom, 'telephone', telephone),
    'lignes', jsonb_build_array(
      jsonb_build_object('produit_id', pg_temp.id('thieb'), 'quantite', quantite),
      jsonb_build_object('produit_id', pg_temp.id('bissap'), 'quantite', 1)))) c
$$;
grant execute on function pg_temp.commande(text, text, text, integer) to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select pg_temp.commande('stat-000001', 'Moussa', '77 123 45 67', 2);
select pg_temp.commande('stat-000002', 'Moussa', '77 123 45 67', 1);
select pg_temp.commande('stat-000003', 'Fatou', '76 000 00 01', 1);
reset role;
insert into ids select 'moussa', id from public.clients where telephone = '77 123 45 67';
insert into ids select 'fatou', id from public.clients where telephone = '76 000 00 01';
insert into ids select 'c3', id from public.commandes where cle_idempotence = 'stat-000003';
update public.commandes set statut = 'annulee', motif_annulation = 'Test', annulee_le = now() where id = pg_temp.id('c3');

-- 1. Fichier clients : totaux, recherche, cloisonnement.
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select is(jsonb_array_length(public.fichier_clients(pg_temp.id('awa'))), 2, 'Awa voit ses deux clients');
select is((select x ->> 'commandes' from jsonb_array_elements(public.fichier_clients(pg_temp.id('awa'))) x
           where x ->> 'prenom' = 'Moussa'), '2', 'Nombre de commandes de Moussa');
select is((select x ->> 'total' from jsonb_array_elements(public.fichier_clients(pg_temp.id('awa'))) x
           where x ->> 'prenom' = 'Moussa'), '12500', 'Total dépensé par Moussa');
select is((select x ->> 'commandes' from jsonb_array_elements(public.fichier_clients(pg_temp.id('awa'))) x
           where x ->> 'prenom' = 'Fatou'), '0', 'Une commande annulée ne compte pas');
select is(public.fichier_clients(pg_temp.id('awa'), 'mous') -> 0 ->> 'prenom', 'Moussa', 'Recherche par prénom');
select is(public.fichier_clients(pg_temp.id('awa'), '771234') -> 0 ->> 'prenom', 'Moussa', 'Recherche par téléphone');
select is(jsonb_array_length(public.fichier_clients(pg_temp.id('awa'), 'zzz')), 0, 'Recherche sans résultat');
select is(jsonb_array_length(public.fiche_client(pg_temp.id('moussa')) -> 'commandes'), 2, 'Historique sur la fiche');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000002"}';
select throws_ok($$ select public.fichier_clients(pg_temp.id('awa')) $$, '42501', 'Accès refusé',
  'Bruno ne voit pas les clients d''Awa');
select throws_ok($$ select public.fiche_client(pg_temp.id('moussa')) $$, '42501', 'Accès refusé',
  'Ni leur fiche');

-- 2. Consentement daté, e-mail vérifié, anonymisation sans toucher aux montants.
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select throws_ok($$ select public.modifier_client(pg_temp.id('moussa'), 'Moussa', 'Diop', 'pas-un-mail', null, true) $$,
  '22023', 'Adresse e-mail invalide', 'E-mail vérifié');
select lives_ok($$ select public.modifier_client(pg_temp.id('moussa'), 'Moussa', 'Diop', 'Moussa@Exemple.sn',
  'Sans piment', true) $$, 'Awa complète la fiche');
select isnt(public.fiche_client(pg_temp.id('moussa')) ->> 'consentement_le', null, 'Le consentement est daté');
select is(public.fiche_client(pg_temp.id('moussa')) ->> 'email', 'moussa@exemple.sn', 'E-mail enregistré');
select lives_ok($$ select public.modifier_client(pg_temp.id('moussa'), 'Moussa', 'Diop', null, null, false) $$,
  'Retrait du consentement');
select is(public.fiche_client(pg_temp.id('moussa')) ->> 'consentement_le', null, 'Plus de date de consentement');
select lives_ok($$ select public.anonymiser_client(pg_temp.id('moussa')) $$, 'Anonymisation');
select is(public.fiche_client(pg_temp.id('moussa')) ->> 'telephone', null, 'Téléphone effacé');
reset role;
select is((select count(*)::integer from public.commandes where client_id = pg_temp.id('moussa')
           and telephone_client is null and prenom_client is null and total = 8000), 1,
  'Les commandes perdent les coordonnées mais gardent leurs montants');

-- 3. Statistiques : essentielles pour tous, avancées en Premium.
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
create temporary table stats as
  select public.statistiques_restaurant(pg_temp.id('awa'), current_date - 2, current_date + 2) as s;
select is((select s ->> 'chiffre_affaires' from stats), '12500', 'Chiffre d''affaires sans les annulées');
select is((select s -> 'meilleurs_produits' -> 0 ->> 'nom' from stats), 'Thiéboudienne', 'Produit le plus vendu');
select is((select s -> 'annulees' ->> 'commandes' from stats), '1', 'Commandes annulées (Premium, en essai)');
reset role;
update public.abonnements set plan_id = (select id from public.plans_tarifaires where code = 'essentielle'),
  statut = 'actif' where restaurant_id = pg_temp.id('awa');
set local role authenticated;
select is(public.statistiques_restaurant(pg_temp.id('awa'), current_date - 2, current_date + 2) -> 'annulees', null,
  'En Essentielle, pas d''indicateurs avancés');
select throws_ok($$ select * from public.export_commandes(pg_temp.id('awa'), current_date - 2, current_date + 2) $$,
  '42501', 'L''export CSV est réservé à la formule Premium', 'Export CSV en Premium seulement');

select * from finish();
rollback;

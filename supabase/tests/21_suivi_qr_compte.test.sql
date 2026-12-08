-- Tests du bloc B20 : e-mail de confirmation, QR codes de table et de chevalet, compte client.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(16);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'fatou@test.local', '{"prenom":"Fatou"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;
-- Les visiteurs n'ont pas d'identité.
set local request.jwt.claims = '{}';

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants;
insert into ids values ('thieb', gen_random_uuid()), ('t4', gen_random_uuid()), ('c7', gen_random_uuid());
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant select on ids to anon, authenticated;
grant execute on function pg_temp.id(text) to anon, authenticated;

insert into public.produits (id, restaurant_id, nom, prix) values
  (pg_temp.id('thieb'), pg_temp.id('awa'), 'Thiéboudienne', 3500);
update public.restaurants set presence_marketplace = 'vitrine' where id = pg_temp.id('awa');
update public.modes_commande set actif = true
where restaurant_id = pg_temp.id('awa') and mode in ('sur_place', 'click_collect');
insert into public.horaires_restaurants (restaurant_id, mode, jour_semaine, heure_ouverture, heure_fermeture)
select pg_temp.id('awa'), m, j, '00:00', '23:59'
from generate_series(1, 7) j, unnest(array['sur_place', 'click_collect']::public.mode_commande[]) m;
insert into public.tables_restaurant (id, restaurant_id, nom) values (pg_temp.id('t4'), pg_temp.id('awa'), '4');
insert into public.chevalets (id, restaurant_id, numero) values (pg_temp.id('c7'), pg_temp.id('awa'), 7);
create temporary table jetons (cle text primary key, valeur text);
insert into jetons select 't4', qr_jeton from public.tables_restaurant;
insert into jetons select 'c7', qr_jeton from public.chevalets;
create function pg_temp.jeton(cle_cherchee text) returns text language sql stable
  as $$ select valeur from jetons where cle = cle_cherchee $$;
grant select on jetons to anon, authenticated;
grant execute on function pg_temp.jeton(text) to anon, authenticated;

create function pg_temp.panier(cle text, client jsonb default '{"prenom": "Moussa"}')
  returns jsonb language sql stable as $$
  select jsonb_build_object('cle', cle, 'client', client,
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', pg_temp.id('thieb'), 'quantite', 1)))
$$;
grant execute on function pg_temp.panier(text, jsonb) to anon, authenticated;
create temporary table resultats (cle text primary key, valeur jsonb);
grant select, insert on resultats to anon, authenticated;

-- 1. QR codes : réservés au Premium (essai Premium à la création), avec une vitrine publique.
set local role anon;
select is(public.carte_qr(pg_temp.jeton('t4')) ->> 'emplacement', 'Table 4', 'Le QR code de table ouvre la bonne table');
select is(public.carte_qr(pg_temp.jeton('c7')) ->> 'emplacement', 'Chevalet 7', 'Le QR code de chevalet aussi');
select is(public.carte_qr('0123456789abcdef0123456789abcdef'), null, 'Un jeton inconnu ne montre rien');
select throws_ok($$ select public.commander_par_qr(pg_temp.jeton('t4'), pg_temp.panier('qr-000001', '{}')) $$,
  '22023', 'Indiquez votre prénom', 'Le prénom est demandé');
insert into resultats values ('qr', public.commander_par_qr(pg_temp.jeton('t4'), pg_temp.panier('qr-000002',
  '{"prenom": "Moussa", "email": "Moussa@Exemple.sn"}')));
reset role;
select is((select mode || ' ' || origine || ' ' || emplacement from public.commandes),
  'sur_place qr_code Table 4', 'La commande arrive en sur place, à la table, par QR code');
select is((select email_client from public.commandes), 'moussa@exemple.sn', 'L''e-mail est gardé pour la confirmation');
select is((select valeur ->> 'email' from resultats where cle = 'qr'), 'moussa@exemple.sn',
  'L''e-mail est rendu pour envoyer la confirmation');
set local role anon;
select is(public.suivi_commande((select valeur ->> 'code_suivi' from resultats where cle = 'qr')) ->> 'emplacement',
  'Table 4', 'Le suivi montre la table');
select throws_ok($$ select public.commander_par_qr(pg_temp.jeton('t4'),
    pg_temp.panier('qr-000003', '{"prenom": "Moussa", "email": "pas-un-email"}')) $$,
  '22023', 'Adresse e-mail invalide', 'Un e-mail invalide est refusé');
reset role;

-- 2. Table désactivée ou restaurant passé en formule Essentielle : le QR code ne marche plus.
update public.tables_restaurant set actif = false where id = pg_temp.id('t4');
set local role anon;
select throws_ok($$ select public.commander_par_qr(pg_temp.jeton('t4'), pg_temp.panier('qr-000004')) $$,
  'P0002', 'Ce QR code n''est plus valable', 'Table désactivée : QR code refusé');
reset role;
update public.abonnements set plan_id = (select id from public.plans_tarifaires where code = 'essentielle'),
  statut = 'actif' where restaurant_id = pg_temp.id('awa');
set local role anon;
select is(public.carte_qr(pg_temp.jeton('c7')), null, 'Sans Premium, le QR code ne montre rien');
reset role;

-- 3. Compte client : Fatou commande connectée et retrouve son historique, pas celui des autres.
update public.restaurants set presence_marketplace = 'commande' where id = pg_temp.id('awa');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000002"}';
insert into resultats values ('fatou', public.commander_en_ligne('chez-awa', pg_temp.panier('web-000001',
  '{"prenom": "Fatou", "telephone": "77 000 00 01", "email": "fatou@test.local"}') || '{"mode": "click_collect"}'));
select is(jsonb_array_length(public.mes_commandes()), 1, 'Fatou voit sa commande');
select is(public.mes_commandes() -> 0 ->> 'restaurant', 'Chez Awa', 'Avec le nom du restaurant');
select is(public.mes_commandes() -> 0 ->> 'code', (select valeur ->> 'code_suivi' from resultats where cle = 'fatou'),
  'Et le lien de suivi');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select is(jsonb_array_length(public.mes_commandes()), 0, 'Awa ne voit pas les commandes de Fatou');
reset role;
set local request.jwt.claims = '{}';
set local role anon;
select throws_ok($$ select public.mes_commandes() $$, '42501', null, 'Un visiteur n''a pas d''historique');

select * from finish();
rollback;

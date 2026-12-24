-- Numéro affiché : lettre du mode puis rang, par restaurant et par journée (R8.1).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(19);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'kofi@test.local', '{"prenom":"Kofi"}');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select * from public.creer_restaurant('Chez Kofi', 'Abidjan', 'CI', 'XOF', 'Africa/Abidjan');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select case nom when 'Chez Awa' then 'awa' else 'kofi' end, id from public.restaurants;
insert into ids values ('burger', gen_random_uuid()), ('comptoir', gen_random_uuid()),
  ('public', gen_random_uuid()), ('cuisine', gen_random_uuid());
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant select on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;

insert into public.produits (id, restaurant_id, nom, prix, tva_sur_place_pdm) values
  (pg_temp.id('burger'), pg_temp.id('awa'), 'Burger', 3000, 1800);
insert into public.ecrans (id, restaurant_id, nom, type, parametres) values
  (pg_temp.id('comptoir'), pg_temp.id('awa'), 'Comptoir', 'comptoir', '{}'),
  (pg_temp.id('public'), pg_temp.id('awa'), 'Public', 'statut_client', '{}'),
  (pg_temp.id('cuisine'), pg_temp.id('awa'), 'Cuisine', 'toutes_commandes', '{}');

-- Commande posée directement, pour choisir son jour (en jours par rapport à aujourd'hui) et son mode.
create sequence pg_temp.rang start 100;
create function pg_temp.poser(restaurant text, mode text, decalage integer default 0,
  statut text default 'nouvelle', programmee timestamptz default null, prise timestamptz default now())
returns text language sql as $$
  insert into public.commandes (restaurant_id, numero, jour_service, mode, statut, total, total_tva,
    cle_idempotence, programmee_pour, cree_le, validee_le)
  select pg_temp.id(restaurant), n, public.jour_service(pg_temp.id(restaurant)) + decalage,
    mode::public.mode_commande, statut::public.statut_commande, 1000, 0, 'numero-' || n, programmee, prise, prise
  from (select nextval('pg_temp.rang')::integer as n) x
  returning numero_affiche
$$;

-- ---------------------------------------------------------------------------
-- Lettres et rangs
-- ---------------------------------------------------------------------------
select is(pg_temp.poser('awa', 'sur_place'), 'S1', 'Sur place : S');
select is(pg_temp.poser('awa', 'emporter'), 'E1', 'À emporter : E, avec son propre rang');
select is(pg_temp.poser('awa', 'livraison'), 'L1', 'Livraison : L');
select is(pg_temp.poser('awa', 'click_collect'), 'E2', 'À emporter en ligne : E, à la suite');
select is(pg_temp.poser('awa', 'livraison'), 'L2', 'La livraison suivante est L2');
select is(pg_temp.poser('kofi', 'livraison'), 'L1', 'Chaque restaurant a ses numéros');
select is(pg_temp.poser('awa', 'livraison', -1, 'nouvelle', null, now() - interval '20 hours'), 'L1',
  'Chaque journée a ses rangs');
select throws_ok($$ update public.commandes set numero_affiche = 'L1'
    where restaurant_id = pg_temp.id('awa') and numero_affiche = 'L2' $$,
  '23505', null, 'La base refuse deux fois le même numéro le même jour');

-- ---------------------------------------------------------------------------
-- Commandes d'un jour passé encore à l'écran
-- ---------------------------------------------------------------------------
select is(pg_temp.poser('kofi', 'emporter', -1, 'nouvelle', now() + interval '1 hour', now() - interval '20 hours'), 'E1',
  'Hier, une commande est prise pour aujourd''hui');
select is(pg_temp.poser('kofi', 'emporter'), 'E2', 'Aujourd''hui, son numéro est sauté');
select is(pg_temp.poser('kofi', 'sur_place', -1, 'nouvelle', null, now() - interval '20 hours'), 'S1',
  'Hier, une commande est oubliée');
select is(pg_temp.poser('kofi', 'sur_place'), 'S1', 'Un oubli d''hier ne décale pas les numéros du jour');

-- ---------------------------------------------------------------------------
-- Numéro rendu par les fonctions
-- ---------------------------------------------------------------------------
select pg_temp.poser('awa', 'sur_place', -1, 'nouvelle', null, now() - interval '20 hours');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
create temporary table creee as select * from public.creer_commande(pg_temp.id('awa'), jsonb_build_object(
  'cle', 'commande-01', 'mode', 'sur_place',
  'lignes', jsonb_build_array(jsonb_build_object('produit_id', pg_temp.id('burger'), 'quantite', 1))));
select is((select c.numero_affiche from public.commandes c join creee on creee.id = c.id), 'S2',
  'Une commande de la caisse suit la même règle');
select is(public.flux_ecran(pg_temp.id('cuisine')) #>> '{taches,0,numero_affiche}', 'S2', 'Écran cuisine');
select is((select count(*)::int from jsonb_array_elements(public.flux_ecran(pg_temp.id('comptoir')) -> 'commandes') c
  where c ->> 'numero_affiche' = 'E2'), 1, 'Écran comptoir');
select is((select count(*)::int from jsonb_array_elements(public.flux_ecran(pg_temp.id('public')) -> 'commandes') c
  where c ->> 'numero_affiche' = 'S1'), 1,
  'Écran des clients : la commande oubliée hier n''y double pas celle d''aujourd''hui');
select is(public.creer_commande_test(pg_temp.id('awa')) ->> 'numero_affiche', 'S3', 'Commande de test');
create temporary table emis as select public.emettre_ticket((select id from creee)) as id;
select is((select t.contenu #>> '{commande,numero_affiche}' from public.tickets t join emis on emis.id = t.id),
  'S2', 'Ticket de caisse');
reset role;
select is((select prive.contenu_bon((select id from creee), 'ticket_preparation') ->> 'numero_affiche'), 'S2',
  'Bon de cuisine imprimé');

select * from finish();
rollback;

-- Écran comptoir : contenu d'une commande (R11.12), accès et confidentialité.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(13);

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
insert into ids values ('burger', gen_random_uuid()), ('soda', gen_random_uuid()),
  ('comptoir', gen_random_uuid()), ('public', gen_random_uuid()), ('comptoir_kofi', gen_random_uuid());
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant select, insert on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;

insert into public.produits (id, restaurant_id, nom, prix, tva_sur_place_pdm) values
  (pg_temp.id('burger'), pg_temp.id('awa'), 'Burger', 3000, 1800),
  (pg_temp.id('soda'), pg_temp.id('awa'), 'Soda', 500, 1800);
insert into public.ecrans (id, restaurant_id, nom, type, parametres) values
  (pg_temp.id('comptoir'), pg_temp.id('awa'), 'Comptoir', 'comptoir', '{}'),
  (pg_temp.id('public'), pg_temp.id('awa'), 'Public', 'statut_client', '{}'),
  (pg_temp.id('comptoir_kofi'), pg_temp.id('kofi'), 'Comptoir', 'comptoir', '{}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
insert into ids select 'commande', id from public.creer_commande(pg_temp.id('awa'), jsonb_build_object(
  'cle', 'commande-01', 'mode', 'sur_place', 'instructions', 'Client pressé',
  'client', jsonb_build_object('prenom', 'Moussa', 'nom', 'Diop', 'telephone', '+221 77 000 00 00'),
  'lignes', jsonb_build_array(
    jsonb_build_object('produit_id', pg_temp.id('burger'), 'quantite', 2, 'instructions', 'Sans oignon'),
    jsonb_build_object('produit_id', pg_temp.id('soda'), 'quantite', 1))));
reset role;
insert into public.options_lignes_commande (restaurant_id, ligne_id, etape_titre, nom_choix, prix_supplement, quantite)
select restaurant_id, id, 'Suppléments', 'Fromage', 300, 2 from public.lignes_commande
where commande_id = pg_temp.id('commande') and nom_produit = 'Burger';

create function pg_temp.contenu(ecran text) returns jsonb language sql stable
  as $$ select public.contenu_commande_ecran(pg_temp.id('commande'), pg_temp.id(ecran)) $$;
grant execute on function pg_temp.contenu(text) to authenticated;

set local role authenticated;
select is(jsonb_array_length(pg_temp.contenu('comptoir') -> 'lignes'), 2, 'Toutes les lignes de la commande');
select is(pg_temp.contenu('comptoir') #>> '{lignes,0,produit}', 'Burger', 'Dans l''ordre de la commande');
select is(pg_temp.contenu('comptoir') #>> '{lignes,0,quantite}', '2', 'Quantité');
select is(pg_temp.contenu('comptoir') #>> '{lignes,0,instructions}', 'Sans oignon', 'Note du produit');
select is(pg_temp.contenu('comptoir') #> '{lignes,0,options}',
  '[{"etape": "Suppléments", "nom": "Fromage", "quantite": 2}]'::jsonb, 'Suppléments, sans leur prix');
select is(pg_temp.contenu('comptoir') ->> 'instructions', 'Client pressé', 'Note de la commande');
select is(pg_temp.contenu('comptoir') ->> 'fuseau', 'Africa/Dakar', 'Heure dans le fuseau du restaurant');
select ok(pg_temp.contenu('comptoir')::text !~ 'Diop|77 000|3000|prix|total', 'Ni nom, ni téléphone, ni montant');

select throws_ok($$ select pg_temp.contenu('public') $$, 'P0002', 'Cette commande n''est plus en cours',
  'L''écran public ne montre jamais le contenu');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select throws_ok($$ select pg_temp.contenu('comptoir') $$, 'P0002', 'Écran introuvable',
  'Un autre restaurant n''utilise pas cet écran');
select throws_ok($$ select pg_temp.contenu('comptoir_kofi') $$, 'P0002', 'Cette commande n''est plus en cours',
  'Ni ne lit la commande depuis son propre écran');

set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select public.annuler_commande(pg_temp.id('commande'), 'Test du contenu');
select throws_ok($$ select pg_temp.contenu('comptoir') $$, 'P0002', 'Cette commande n''est plus en cours',
  'Une commande annulée ne s''ouvre plus');
reset role;
select ok(not has_function_privilege('anon', 'public.contenu_commande_ecran(uuid, uuid)', 'execute'),
  'Fermé aux visiteurs');

select * from finish();
rollback;

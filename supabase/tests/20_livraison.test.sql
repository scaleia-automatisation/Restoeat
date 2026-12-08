-- Tests du bloc B19 : livraison (zone, frais, minimum, adresse, bons imprimés).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(13);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants;
insert into ids values ('thieb', gen_random_uuid());
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant select on ids to anon, authenticated;
grant execute on function pg_temp.id(text) to anon, authenticated;

insert into public.produits (id, restaurant_id, nom, prix) values
  (pg_temp.id('thieb'), pg_temp.id('awa'), 'Thiéboudienne', 3500);
update public.restaurants set presence_marketplace = 'commande', latitude = 14.6928, longitude = -17.4467
where id = pg_temp.id('awa');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select lives_ok($$ update public.modes_commande set actif = true, frais_livraison = 1000, minimum_commande = 5000,
  rayon_livraison_km = 5, zone_livraison = 'Plateau et Médina', modalites_remise = 'Le livreur vous appelle'
where restaurant_id = pg_temp.id('awa') and mode = 'livraison' $$, 'Awa règle sa livraison, rayon et modalités compris');
reset role;
set local request.jwt.claims = '{}';
insert into public.horaires_restaurants (restaurant_id, mode, jour_semaine, heure_ouverture, heure_fermeture)
select pg_temp.id('awa'), 'livraison', j, '00:00', '23:59' from generate_series(1, 7) j;

create function pg_temp.panier(cle text, quantite integer default 2, livraison jsonb default
  '{"adresse": "12 rue Carnot, Plateau", "indications": "2e étage", "latitude": 14.6937, "longitude": -17.4441}')
  returns jsonb language sql stable as $$
  select jsonb_build_object('cle', cle, 'mode', 'livraison', 'livraison', livraison,
    'client', jsonb_build_object('prenom', 'Moussa', 'telephone', '77 123 45 67'),
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', pg_temp.id('thieb'), 'quantite', quantite)))
$$;
grant execute on function pg_temp.panier(text, integer, jsonb) to anon;
create temporary table resultats (cle text primary key, valeur jsonb);
grant select, insert on resultats to anon;

set local role anon;
select is((select m ->> 'modalites_remise' from jsonb_array_elements(public.vitrine_restaurant('chez-awa') -> 'modes') m
           where m ->> 'mode' = 'livraison'), 'Le livreur vous appelle',
  'La fiche publique montre les modalités de remise');
select throws_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('liv-000001', livraison => '{}')) $$,
  '22023', 'Indiquez l''adresse de livraison', 'L''adresse est obligatoire');
select throws_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('liv-000002', quantite => 1)) $$,
  '22023', 'Le minimum de commande pour la livraison n''est pas atteint', 'Minimum de commande');
select throws_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('liv-000003',
    livraison => '{"adresse": "Route de Rufisque", "latitude": 14.75, "longitude": -17.0}')) $$,
  '22023', 'Cette adresse est hors de la zone de livraison', 'Hors du rayon de livraison');
insert into resultats values ('ok', public.commander_en_ligne('chez-awa', pg_temp.panier('liv-000004')));
select is((select valeur ->> 'numero' from resultats), '1', 'Commande livrée enregistrée');
select lives_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('liv-000004')) $$,
  'Un double envoi ne recrée rien');
reset role;
select is((select total || ' ' || frais_livraison from public.commandes), '8000 1000',
  'Les frais s''ajoutent une seule fois au total');
select is((select adresse_livraison || ' / ' || indications_livraison from public.commandes),
  '12 rue Carnot, Plateau / 2e étage', 'Adresse et indications enregistrées');
select is((select prive.contenu_bon(id, 'ticket_preparation') #>> '{livraison,adresse}' from public.commandes),
  '12 rue Carnot, Plateau', 'L''adresse figure sur le bon de préparation');
select is((select prive.contenu_bon(id, 'ticket_preparation') #>> '{livraison,frais}' from public.commandes),
  null, 'Pas de montant sur le bon de cuisine');
set local role anon;
select is(public.suivi_commande((select valeur ->> 'code_suivi' from resultats)) ->> 'frais_livraison', '1000',
  'Le suivi montre les frais de livraison');
select throws_ok($$ select public.commander_en_ligne('chez-awa',
    pg_temp.panier('liv-000005') || '{"mode": "emporter"}') $$,
  '22023', 'Choisissez le retrait ou la livraison', 'À emporter ne se commande pas en ligne');

select * from finish();
rollback;

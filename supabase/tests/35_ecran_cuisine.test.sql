-- Tests : paiement, origine, ordre des choix, tri et oublis des jours passés sur l'écran cuisine.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(28);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'kofi@test.local', '{"prenom":"Kofi"}');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants;
insert into ids select c, gen_random_uuid()
from unnest(array['burger', 'soda', 'cuisson', 'sauce', 'saignant', 'mayo', 'ketchup', 'ecran']) c;
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant select, insert on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;

insert into public.produits (id, restaurant_id, nom, prix) values
  (pg_temp.id('burger'), pg_temp.id('awa'), 'Burger', 3000),
  (pg_temp.id('soda'), pg_temp.id('awa'), 'Soda', 500);
insert into public.etapes_composition (id, restaurant_id, produit_id, type, titre, obligatoire, choix_min, position) values
  (pg_temp.id('cuisson'), pg_temp.id('awa'), pg_temp.id('burger'), 'composition', 'Cuisson', false, 0, 1),
  (pg_temp.id('sauce'), pg_temp.id('awa'), pg_temp.id('burger'), 'composition', 'Sauce', false, 0, 2);
insert into public.choix_composition (id, restaurant_id, etape_id, nom, prix_supplement, quantite_max) values
  (pg_temp.id('saignant'), pg_temp.id('awa'), pg_temp.id('cuisson'), 'Saignant', 0, 1),
  (pg_temp.id('mayo'), pg_temp.id('awa'), pg_temp.id('sauce'), 'Mayo', 0, 1),
  (pg_temp.id('ketchup'), pg_temp.id('awa'), pg_temp.id('sauce'), 'Ketchup', 0, 1);
insert into public.ecrans (id, restaurant_id, nom, type)
values (pg_temp.id('ecran'), pg_temp.id('awa'), 'Cuisine', 'toutes_commandes');
insert into public.employes (restaurant_id, utilisateur_id, role_id)
select pg_temp.id('awa'), 'bbbbbbbb-0000-0000-0000-000000000002', id from public.roles where code = 'cuisinier' and systeme;

create function pg_temp.commander(cle text) returns uuid language sql volatile as $$
  select id from public.creer_commande(pg_temp.id('awa'), jsonb_build_object('cle', cle, 'mode', 'sur_place',
    'lignes', jsonb_build_array(
      jsonb_build_object('produit_id', pg_temp.id('soda'), 'quantite', 1),
      jsonb_build_object('produit_id', pg_temp.id('burger'), 'quantite', 1, 'options', jsonb_build_array(
        jsonb_build_object('choix_id', pg_temp.id('mayo'), 'quantite', 1),
        jsonb_build_object('choix_id', pg_temp.id('ketchup'), 'quantite', 1),
        jsonb_build_object('choix_id', pg_temp.id('saignant'), 'quantite', 1))))))
$$;
create function pg_temp.flux() returns jsonb language sql volatile as $$
  select public.flux_ecran(pg_temp.id('ecran')) $$;
grant execute on function pg_temp.commander(text), pg_temp.flux() to authenticated;

set local role authenticated;
insert into ids values ('c1', pg_temp.commander('cle-commande-1'));
insert into ids values ('c2', pg_temp.commander('cle-commande-2'));

select is(pg_temp.flux() #>> '{taches,0,produit}', 'Soda', 'Les produits suivent l''ordre de la commande');
select is((select string_agg(o ->> 'nom', ', ' order by rang)
  from jsonb_array_elements(pg_temp.flux() #> '{taches,1,options}') with ordinality as x(o, rang)),
  'Saignant, Mayo, Ketchup', 'Les choix suivent l''ordre des étapes du produit');
select is(pg_temp.flux() #>> '{taches,1,options,0,etape}', 'Cuisson', 'Chaque choix donne son étape');
select is(pg_temp.flux() #>> '{taches,0,statut_paiement}', 'non_payee', 'Non payée au départ');
select is(pg_temp.flux() #>> '{taches,0,origine}', 'caisse', 'L''origine est donnée');
select is(pg_temp.flux() ->> 'peut_supprimer', 'true', 'Le propriétaire peut supprimer une commande');
select is((select count(*)::int from jsonb_array_elements(pg_temp.flux() -> 'taches') t
  where t ?| array['total', 'montant_paye', 'telephone_client', 'nom_client']), 0, 'Jamais de montant ni de téléphone');

-- Écran comptoir : heure d'enregistrement, contenu dans l'ordre des étapes.
reset role;
insert into ids values ('comptoir', gen_random_uuid()), ('public', gen_random_uuid());
insert into public.ecrans (id, restaurant_id, nom, type) values
  (pg_temp.id('comptoir'), pg_temp.id('awa'), 'Comptoir', 'comptoir'),
  (pg_temp.id('public'), pg_temp.id('awa'), 'Salle', 'statut_client');
set local role authenticated;
select ok(public.flux_ecran(pg_temp.id('comptoir')) #>> '{commandes,0,recue_le}' is not null,
  'Le comptoir sait quand la commande a été enregistrée');
select is(public.flux_ecran(pg_temp.id('public')) #>> '{commandes,0,recue_le}', null, 'Pas l''écran public');
select is(public.contenu_commande_ecran(pg_temp.id('c1'), pg_temp.id('comptoir')) #>> '{lignes,1,options,0,nom}', 'Saignant',
  'Le contenu ouvert au comptoir suit l''ordre des étapes');

-- Un paiement met l'écran à jour et prévient les appareils (maj_le est suivi en temps réel).
reset role;
update public.taches_preparation set maj_le = '2020-01-01' where restaurant_id = pg_temp.id('awa');
update public.commandes set statut_paiement = 'payee', origine = 'marketplace' where id = pg_temp.id('c1');
select ok((select bool_and(maj_le > '2020-01-01') from public.taches_preparation where commande_id = pg_temp.id('c1')),
  'Le paiement signale la commande aux écrans');
select ok((select bool_and(maj_le = '2020-01-01') from public.taches_preparation where commande_id = pg_temp.id('c2')),
  'Les autres commandes ne bougent pas');
set local role authenticated;
select is(pg_temp.flux() #>> '{taches,0,statut_paiement}', 'payee', 'Payée sur l''écran');
select is(pg_temp.flux() #>> '{taches,0,origine}', 'marketplace', 'Origine marketplace sur l''écran');

-- Heure demandée : cuisine et comptoir ; adresse : comptoir seulement ; écran public : rien.
reset role;
update public.commandes set mode = 'livraison', heure_souhaitee = '2026-12-24 19:30+00', adresse_livraison = 'Rue 12'
where id = pg_temp.id('c1');
set local role authenticated;
select is((pg_temp.flux() #>> '{taches,0,heure_prevue}')::timestamptz, '2026-12-24 19:30+00'::timestamptz,
  'La cuisine voit l''heure demandée');
select ok(pg_temp.flux()::text not like '%Rue 12%', 'La cuisine ne voit pas l''adresse');
select is(public.flux_ecran(pg_temp.id('comptoir')) #>> '{commandes,0,adresse_livraison}', 'Rue 12',
  'Le comptoir voit l''adresse de livraison');
select is((public.flux_ecran(pg_temp.id('comptoir')) #>> '{commandes,0,heure_prevue}')::timestamptz,
  '2026-12-24 19:30+00'::timestamptz, 'Le comptoir voit l''heure demandée');
select ok(public.flux_ecran(pg_temp.id('public')) #>> '{commandes,0,heure_prevue}' is null
  and public.flux_ecran(pg_temp.id('public'))::text not like '%Rue 12%', 'L''écran public ne montre ni heure ni adresse');
select is(pg_temp.flux() #>> '{restaurant,fuseau}', 'Africa/Dakar', 'Le fuseau du restaurant est donné');

-- La plus ancienne d'abord, quel que soit le numéro.
reset role;
update public.commandes set validee_le = now() - interval '5 minutes' where id = pg_temp.id('c2');
set local role authenticated;
select is(pg_temp.flux() #>> '{taches,0,numero}', '2', 'Première commandée, première affichée');

-- Une commande oubliée depuis deux jours quitte l'écran, une commande récente y reste.
reset role;
update public.taches_preparation set recue_le = now() - interval '2 days' where commande_id = pg_temp.id('c2');
set local role authenticated;
select is((select count(distinct t ->> 'commande_id')::int from jsonb_array_elements(pg_temp.flux() -> 'taches') t), 1,
  'Une commande oubliée des jours passés quitte l''écran');
select is((select statut::text from public.commandes where id = pg_temp.id('c2')), 'nouvelle',
  'Elle reste dans la liste des commandes');

-- Un cuisinier voit l'écran mais ne supprime pas ; le propriétaire supprime (annulation).
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select is(pg_temp.flux() ->> 'peut_supprimer', 'false', 'Un cuisinier ne peut pas supprimer');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select lives_ok($$ select public.annuler_commande(pg_temp.id('c1'), 'Supprimée depuis l''écran cuisine') $$,
  'Le propriétaire supprime la commande');
select is(jsonb_array_length(pg_temp.flux() -> 'taches'), 0, 'Elle disparaît de l''écran');

-- Les numéros repartent à 1 selon l'heure du restaurant, pas l'heure universelle.
reset role;
update public.restaurants set fuseau_horaire = 'Africa/Dakar', heure_debut_journee = '04:00' where id = pg_temp.id('awa');
select is(public.jour_service(pg_temp.id('awa'), '2026-12-24 03:30+00'), '2026-12-23'::date, 'Dakar, 3 h 30 : encore la veille');
update public.restaurants set fuseau_horaire = 'Europe/Paris' where id = pg_temp.id('awa');
select is(public.jour_service(pg_temp.id('awa'), '2026-12-24 03:30+00'), '2026-12-24'::date, 'Paris, 4 h 30 : nouvelle journée');

select * from finish();
rollback;

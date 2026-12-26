-- Tests du parcours client de la borne (R17.23).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(27);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;
set local request.jwt.claims = '{}';

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants;
insert into ids values ('thieb', gen_random_uuid()), ('imp', gen_random_uuid());
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant select on ids to anon, authenticated;
grant execute on function pg_temp.id(text) to anon, authenticated;
create temporary table acces as select slug, (select jeton from public.bornes) as jeton from public.restaurants;
grant select on acces to anon, authenticated;

insert into public.produits (id, restaurant_id, nom, prix) values
  (pg_temp.id('thieb'), pg_temp.id('awa'), 'Thiéboudienne', 3500);
update public.restaurants set presence_marketplace = 'vitrine';
update public.modes_commande set actif = mode in ('sur_place', 'emporter');
delete from public.horaires_restaurants;
insert into public.horaires_restaurants (restaurant_id, mode, jour_semaine, heure_ouverture, heure_fermeture)
select pg_temp.id('awa'), m, j, '00:00', '23:59'
from generate_series(1, 7) j, unnest(array['sur_place', 'emporter']::public.mode_commande[]) m;
update public.moyens_paiement set actif = code <> 'carte_bancaire';

create function pg_temp.borne(cle text, plus jsonb default '{}', jeton_borne text default null)
  returns jsonb language sql volatile as $$
  select public.commander_a_la_borne((select slug from acces), coalesce(jeton_borne, (select jeton from acces)),
    jsonb_build_object('cle', cle, 'mode', 'sur_place', 'paiement', 'comptoir',
      'lignes', jsonb_build_array(jsonb_build_object('produit_id', pg_temp.id('thieb'), 'quantite', 2))) || plus)
$$;
grant execute on function pg_temp.borne(text, jsonb, text) to anon, authenticated;

-- 1. Une borne s'ouvre avec sa clé ; un visiteur sans clé ne commande pas.
set local role anon;
select is(public.borne_restaurant((select jeton from acces)), (select slug from acces), 'La clé ouvre la borne du restaurant');
select is(public.borne_restaurant('inconnu'), null, 'Une clé inconnue n''ouvre rien');
select is((public.reglages_borne((select slug from acces), 'inconnu') ->> 'autorisee')::boolean, false, 'Sans la clé : non autorisée');
select is((public.reglages_borne((select slug from acces), (select jeton from acces)) ->> 'autorisee')::boolean, true, 'Avec la clé : autorisée');
select throws_ok($$ select pg_temp.borne('borne-0001', '{}', 'inconnu') $$, '22023',
  'Cette borne n''est pas activée. Adressez-vous au comptoir', 'Pas de commande sans la clé');
select throws_ok($$ select * from public.bornes $$, '42501', null, 'Un visiteur ne lit pas les clés');

-- 2. Refus simples.
select throws_ok($$ select pg_temp.borne('borne-0002', '{"mode": "livraison"}') $$, '22023',
  'Ce mode de commande n''est pas disponible à la borne', 'Jamais de livraison à la borne');
select throws_ok($$ select pg_temp.borne('borne-0003', '{"paiement": "carte"}') $$, '22023',
  'Le paiement par carte n''est pas disponible', 'Carte bancaire refusée si le restaurant ne l''accepte pas');

-- 3. Commande sans s'identifier : aucune coordonnée, pas de ticket sans imprimante.
select is(pg_temp.borne('borne-0004') ->> 'ticket', 'false', 'Sans imprimante, pas de ticket annoncé');
select is(pg_temp.borne('borne-0004') ->> 'numero_affiche', 'S1', 'Un double envoi rend la même commande');
reset role;
select results_eq($$ select origine::text, mode::text, statut::text, statut_paiement::text, paiement_prevu, client_id, total
  from public.commandes $$,
  $$ values ('borne', 'sur_place', 'en_attente', 'non_payee', 'comptoir', null::uuid, 7000) $$,
  'La commande attend son paiement au comptoir');

-- 4. Ticket imprimé tout de suite, une seule fois.
insert into public.imprimantes (id, restaurant_id, nom, adresse_ip) values (pg_temp.id('imp'), pg_temp.id('awa'), 'Borne', '192.168.1.50');
insert into public.regles_impression (restaurant_id, imprimante_id, document) values
  (pg_temp.id('awa'), pg_temp.id('imp'), 'ticket_client');
insert into public.appareils (restaurant_id, type, nom, derniere_activite_le)
values (pg_temp.id('awa'), 'pont_impression', 'Bridge', now());
update public.moyens_paiement set actif = true;
set local role anon;
select is(pg_temp.borne('borne-0005', '{"mode": "emporter", "paiement": "carte", "client": {"telephone": "772542425"}}') ->> 'ticket',
  'true', 'Le ticket sort dès la validation');
reset role;
select is((select count(*)::integer from public.files_impression), 1, 'Un seul ticket');
select is((select contenu ->> 'paiement_prevu' from public.files_impression), 'carte', 'Le ticket dit comment le client paie');
select is((select mode || ' ' || telephone_client from public.commandes where paiement_prevu = 'carte'), 'emporter 772542425',
  'À emporter, avec le téléphone');
select is((select count(*)::integer from public.clients where telephone = '772542425'), 1, 'Le client a sa fiche');

-- 5. Payée au comptoir : elle part en préparation, sans second ticket.
update public.commandes set montant_paye = total where paiement_prevu = 'carte';
select prive.actualiser_paiement(id) from public.commandes where paiement_prevu = 'carte';
select is((select statut::text from public.commandes where paiement_prevu = 'carte'), 'nouvelle', 'Payée, elle part en préparation');
select is((select count(*)::integer from public.files_impression), 1, 'Le ticket ne sort pas une seconde fois');

-- 6. Carte de fidélité et e-mail.
insert into public.clients (restaurant_id, prenom, carte_fidelite) values (pg_temp.id('awa'), 'Fatou', 'FID-1');
set local role anon;
select lives_ok($$ select pg_temp.borne('borne-0006', '{"client": {"telephone": "772542425"}, "carte_fidelite": "fid-1"}') $$, 'Carte connue');
select lives_ok($$ select pg_temp.borne('borne-0007', '{"carte_fidelite": "NEUVE 9"}') $$, 'Carte jamais vue');
select lives_ok($$ select pg_temp.borne('borne-0008', '{"client": {"telephone": "772542425"}, "carte_fidelite": "AUTRE 3"}') $$, 'Carte inconnue, client connu');
select lives_ok($$ select pg_temp.borne('borne-0009', '{"client": {"email": "Moussa@Exemple.sn"}}') $$, 'E-mail');
reset role;
select is((select cl.prenom from public.commandes c join public.clients cl on cl.id = c.client_id where c.carte_fidelite = 'FID-1'),
  'Fatou', 'La carte désigne le client');
select isnt((select client_id from public.commandes where carte_fidelite = 'NEUVE 9'), null, 'Une carte jamais vue ouvre une fiche');
select is((select carte_fidelite from public.clients where telephone = '772542425'), null,
  'Une carte saisie à la borne n''est pas rattachée au client d''un autre numéro');
select is((select cl.email from public.commandes c join public.clients cl on cl.id = c.client_id where c.email_client is not null),
  'moussa@exemple.sn', 'L''e-mail ouvre une fiche');

-- 7. Un employé connecté sur la borne n'est pas le client.
update public.parametres_restaurants set fidelite_depuis = null;
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select pg_temp.borne('borne-0010', '{"carte_fidelite": "FID-1"}', 'inconnu') is not null;
reset role;
select results_eq($$ select client_id, cree_par, carte_fidelite from public.commandes where cle_idempotence = 'web:borne-0010' $$,
  $$ values (null::uuid, null::uuid, null::text) $$,
  'Ni compte de l''employé, ni carte quand la fidélité est désactivée');

select * from finish();
rollback;

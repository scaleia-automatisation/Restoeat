-- Tests du boutons « Vider l'écran » et « Épurer l'écran » du comptoir (R11.25, R11.26).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(17);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'bruno@test.local', '{"prenom":"Bruno"}');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants where slug = 'chez-awa';
insert into ids values ('comptoir', gen_random_uuid()), ('bar', gen_random_uuid()), ('cuisine', gen_random_uuid()),
  ('salle', gen_random_uuid());
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
-- Numéros des commandes remises affichées par un écran.
create function pg_temp.remises(cle_ecran text) returns text language sql volatile
  as $$ select coalesce(string_agg(r ->> 'numero', ',' order by (r ->> 'numero')::integer), '')
    from jsonb_array_elements(public.jours_comptoir(pg_temp.id(cle_ecran)) -> 'remises') r $$;
-- Commandes à remettre ou en cuisine affichées par un écran.
create function pg_temp.en_cours(cle_ecran text) returns text language sql volatile
  as $$ select coalesce(string_agg(c ->> 'numero', ',' order by (c ->> 'numero')::integer), '')
    from jsonb_array_elements(public.flux_ecran(pg_temp.id(cle_ecran)) -> 'commandes') c $$;
grant select on ids to authenticated;
grant execute on function pg_temp.id(text), pg_temp.remises(text), pg_temp.en_cours(text) to authenticated;
insert into public.ecrans (id, restaurant_id, nom, type) values
  (pg_temp.id('comptoir'), pg_temp.id('awa'), 'Comptoir', 'comptoir'),
  (pg_temp.id('bar'), pg_temp.id('awa'), 'Bar', 'comptoir'),
  (pg_temp.id('cuisine'), pg_temp.id('awa'), 'Cuisine', 'toutes_commandes'),
  (pg_temp.id('salle'), pg_temp.id('awa'), 'Salle', 'statut_client');

insert into public.commandes (restaurant_id, numero, jour_service, mode, statut, statut_paiement, total,
    total_tva, cle_idempotence, terminee_le, validee_le, prete_le)
select pg_temp.id('awa'), n, public.jour_service(pg_temp.id('awa')) - recul, 'emporter',
  statut::public.statut_commande, paiement::public.statut_paiement, 1000, 0, 'vider-000' || n, remise,
  now() - interval '10 minutes', now() - interval '6 minutes'
from (values
  (1, 0, 'recuperee', 'payee', now() - interval '5 minutes'),
  (2, 0, 'recuperee', 'non_payee', now() - interval '5 minutes'),
  (3, 0, 'servie', 'partiellement_payee', now() - interval '5 minutes'),
  (4, 1, 'servie', 'payee', now() - interval '1 day'),
  (5, 0, 'prete', 'payee', null),
  (6, 0, 'recuperee', 'payee', now() + interval '5 minutes')
) v(n, recul, statut, paiement, remise);
create temporary table avant as select * from public.commandes;

set local role authenticated;
select is(pg_temp.remises('comptoir'), '1,2,3,4,6', 'Avant : toutes les commandes remises');
select lives_ok($$ select public.vider_ecran_comptoir(pg_temp.id('comptoir'), false, now()) $$, 'La propriétaire épure l''écran');
select is(pg_temp.remises('comptoir'), '2,3,6',
  'Restent les non payées, les payées en partie et celles remises ensuite');
select is(pg_temp.en_cours('comptoir'), '5', 'Épurer garde les commandes à remettre');
select is(pg_temp.remises('bar'), '1,2,3,4,6', 'L''autre écran comptoir ne change pas');
reset role;
select is_empty($$ select * from public.commandes except select * from avant $$, 'Aucune commande n''est modifiée');

update public.commandes set statut_paiement = 'payee' where cle_idempotence = 'vider-0002';
set local role authenticated;
select is(pg_temp.remises('comptoir'), '3,6', 'Une fois payée, la commande quitte l''écran');

-- Vider : tout ce qui est arrivé avant l'instant affiché.
select lives_ok($$ select public.vider_ecran_comptoir(pg_temp.id('comptoir'), true, now() - interval '20 minutes') $$,
  'Vider jusqu''au dernier affichage');
select is(pg_temp.en_cours('comptoir'), '5', 'Une commande arrivée après le dernier affichage reste');
select lives_ok($$ select public.vider_ecran_comptoir(pg_temp.id('comptoir'), true, now()) $$, 'Vider tout');
select is(pg_temp.en_cours('comptoir') || '/' || pg_temp.remises('comptoir'), '/', 'Plus aucune commande, même non payée');
select is(pg_temp.en_cours('salle'), '5', 'L''écran public ne change pas');
select is(pg_temp.en_cours('bar') || '/' || pg_temp.remises('bar'), '5/1,2,3,4,6', 'L''autre comptoir non plus');
reset role;
-- Commande en ligne passée avant le vidage, reçue en cuisine après : elle s'affiche.
with l as (insert into public.lignes_commande (restaurant_id, commande_id, nom_produit, quantite, prix_unitaire, tva_pdm, position)
  select restaurant_id, id, 'Burger', 1, 1000, 0, 1 from public.commandes where cle_idempotence = 'vider-0005'
  returning id, restaurant_id, commande_id)
insert into public.taches_preparation (restaurant_id, commande_id, ligne_id, quantite, recue_le)
  select restaurant_id, commande_id, id, 1, now() + interval '1 second' from l;
set local role authenticated;
select is(pg_temp.en_cours('comptoir'), '5', 'Une commande reçue en cuisine après le vidage s''affiche');

select throws_ok($$ select public.vider_ecran_comptoir(pg_temp.id('cuisine'), true, now()) $$, 'P0002', 'Écran introuvable',
  'Réservé à l''écran comptoir');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000002"}';
select throws_ok($$ select public.vider_ecran_comptoir(pg_temp.id('comptoir'), false, now()) $$, 'P0002', 'Écran introuvable',
  'Bruno n''y a pas accès');
reset role;
select ok(not has_column_privilege('authenticated', 'public.ecrans', 'vide_le', 'update'),
  'La date ne s''écrit que par la fonction');

select * from finish();
rollback;

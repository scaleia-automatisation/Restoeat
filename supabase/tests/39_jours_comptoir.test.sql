-- Tests des onglets « Aujourd'hui », « Hier » et « Programmées » de l'écran comptoir.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(19);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'bruno@test.local', '{"prenom":"Bruno"}');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants where slug = 'chez-awa';
insert into ids values ('comptoir', gen_random_uuid()), ('cuisine', gen_random_uuid());
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant select on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;
insert into public.ecrans (id, restaurant_id, nom, type) values
  (pg_temp.id('comptoir'), pg_temp.id('awa'), 'Comptoir', 'comptoir'),
  (pg_temp.id('cuisine'), pg_temp.id('awa'), 'Cuisine', 'toutes_commandes');

insert into public.commandes (restaurant_id, numero, jour_service, mode, statut, total, total_tva,
    cle_idempotence, programmee_pour, terminee_le, test, validee_le)
select pg_temp.id('awa'), n, public.jour_service(pg_temp.id('awa')) - recul, 'emporter',
  statut::public.statut_commande, 1000, 0, 'jours-' || recul || '-' || n, pour,
  case when statut = 'recuperee' then now() - make_interval(days => recul) end, essai, now() - make_interval(hours => 20 * recul)
from (values
  (1, 0, 'nouvelle', null::timestamptz, false),
  (2, 0, 'recuperee', null, false),
  (1, 1, 'prete', null, false),
  (2, 1, 'recuperee', null, false),
  (3, 1, 'nouvelle', now(), false),
  (4, 1, 'recuperee', null, true),
  (1, 2, 'recuperee', null, false)
) v(n, recul, statut, pour, essai);

-- Commandes programmées : prise il y a 5 jours pour dans 2 jours, et une ancienne jamais remise.
insert into public.commandes (restaurant_id, numero, jour_service, mode, statut, total, total_tva,
    cle_idempotence, programmee_pour)
values
  (pg_temp.id('awa'), 5, public.jour_service(pg_temp.id('awa')) - 5, 'livraison', 'en_attente', 1000, 0,
    'programmee-loin', now() + interval '2 days'),
  (pg_temp.id('awa'), 6, public.jour_service(pg_temp.id('awa')) - 5, 'emporter', 'en_attente', 1000, 0,
    'programmee-oubliee', now() - interval '3 days');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
create temporary table r as select public.jours_comptoir(pg_temp.id('comptoir')) j;
select is((select jsonb_array_length(j -> 'hier') from r), 1, 'Une seule commande d''hier encore en cours');
select is((select c.cle_idempotence from r, public.commandes c where c.id = (r.j -> 'hier' ->> 0)::uuid), 'jours-1-1',
  'Celle programmée pour aujourd''hui reste dans aujourd''hui');
select is((select jsonb_array_length(j -> 'remises') from r), 2, 'Remises d''hier et d''aujourd''hui, sans test ni avant-hier');
select is((select j -> 'remises' -> 0 ->> 'hier' from r), 'false', 'La plus récente d''abord');
select is((select j -> 'remises' -> 1 ->> 'hier' from r), 'true', 'Puis celle d''hier');
select is((select string_agg(p ->> 'numero', ',') from r, jsonb_array_elements(j -> 'programmees') p), '3,5',
  'Programmées : la plus proche d''abord, sans l''ancienne ni celles sans heure');
select is((select j -> 'programmees' -> 1 ->> 'statut' from r), 'en_attente', 'Même avant l''envoi en cuisine');
select is((select count(*)::integer from r, jsonb_array_elements(j -> 'programmees') p
  where p ?| array['nom_client', 'telephone_client', 'total']), 0, 'Ni nom, ni téléphone, ni montant');

-- Au changement de journée, une commande récente pas encore remise ne quitte pas « Aujourd'hui ».
reset role;
update public.commandes set validee_le = now() - interval '20 minutes' where cle_idempotence = 'jours-1-1';
set local role authenticated;
select is(jsonb_array_length(public.jours_comptoir(pg_temp.id('comptoir')) -> 'hier'), 0,
  'Prise avant minuit, il y a 20 minutes : elle reste dans aujourd''hui');
reset role;
update public.commandes set validee_le = now() - interval '4 hours' where cle_idempotence = 'jours-1-1';
set local role authenticated;
select is(jsonb_array_length(public.jours_comptoir(pg_temp.id('comptoir')) -> 'hier'), 1,
  'Après 3 heures, elle passe dans hier');

-- Heure demandée à la caisse : colonne ajoutée par une autre migration.
reset role;
alter table public.commandes add column if not exists heure_souhaitee timestamptz;
update public.commandes set heure_souhaitee = now() + interval '1 minute' where cle_idempotence = 'jours-0-1';
set local role authenticated;
select is((select string_agg(p ->> 'numero', ',')
  from jsonb_array_elements(public.jours_comptoir(pg_temp.id('comptoir')) -> 'programmees') p), '3,1,5',
  'L''heure demandée à la caisse compte aussi');

-- Paiement et « Voir » (R11.22).
select is((select j -> 'paiements' ->> (j -> 'programmees' -> 1 ->> 'id') from r), 'non_payee', 'Paiement de chaque commande');
select is((select j ->> 'peut_encaisser' from r), 'true', 'La propriétaire peut encaisser');
select is(public.contenu_commande_comptoir((select (j -> 'remises' -> 0 ->> 'id')::uuid from r), pg_temp.id('comptoir'))
  ->> 'fuseau', 'Africa/Dakar', 'Une commande remise s''ouvre encore');
select ok(public.contenu_commande_comptoir((select (j -> 'programmees' -> 1 ->> 'id')::uuid from r), pg_temp.id('comptoir'))
  ->> 'recue_le' is not null, 'Une commande pas encore lancée aussi');
select throws_ok($$ select public.contenu_commande_comptoir((select (j -> 'remises' -> 0 ->> 'id')::uuid from r),
  pg_temp.id('cuisine')) $$, 'P0002', null, 'Seulement depuis l''écran comptoir');

select throws_ok($$ select public.jours_comptoir(pg_temp.id('cuisine')) $$, 'P0002', 'Écran introuvable',
  'Réservé à l''écran comptoir');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000002"}';
select throws_ok($$ select public.jours_comptoir(pg_temp.id('comptoir')) $$, 'P0002', 'Écran introuvable',
  'Bruno n''y a pas accès');

select throws_ok($$ select public.contenu_commande_comptoir(pg_temp.id('awa'), pg_temp.id('comptoir')) $$, 'P0002',
  'Écran introuvable', 'Bruno n''ouvre rien');

select * from finish();
rollback;

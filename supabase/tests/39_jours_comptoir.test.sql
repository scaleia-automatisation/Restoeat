-- Tests des onglets « Aujourd'hui » et « Hier » de l'écran comptoir.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(7);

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
    cle_idempotence, programmee_pour, terminee_le, test)
select pg_temp.id('awa'), n, public.jour_service(pg_temp.id('awa')) - recul, 'emporter',
  statut::public.statut_commande, 1000, 0, 'jours-' || recul || '-' || n, pour,
  case when statut = 'recuperee' then now() - make_interval(days => recul) end, essai
from (values
  (1, 0, 'nouvelle', null::timestamptz, false),
  (2, 0, 'recuperee', null, false),
  (1, 1, 'prete', null, false),
  (2, 1, 'recuperee', null, false),
  (3, 1, 'nouvelle', now(), false),
  (4, 1, 'recuperee', null, true),
  (1, 2, 'recuperee', null, false)
) v(n, recul, statut, pour, essai);

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
create temporary table r as select public.jours_comptoir(pg_temp.id('comptoir')) j;
select is((select jsonb_array_length(j -> 'hier') from r), 1, 'Une seule commande d''hier encore en cours');
select is((select c.cle_idempotence from r, public.commandes c where c.id = (r.j -> 'hier' ->> 0)::uuid), 'jours-1-1',
  'Celle programmée pour aujourd''hui reste dans aujourd''hui');
select is((select jsonb_array_length(j -> 'remises') from r), 2, 'Remises d''hier et d''aujourd''hui, sans test ni avant-hier');
select is((select j -> 'remises' -> 0 ->> 'hier' from r), 'false', 'La plus récente d''abord');
select is((select j -> 'remises' -> 1 ->> 'hier' from r), 'true', 'Puis celle d''hier');
select throws_ok($$ select public.jours_comptoir(pg_temp.id('cuisine')) $$, 'P0002', 'Écran introuvable',
  'Réservé à l''écran comptoir');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000002"}';
select throws_ok($$ select public.jours_comptoir(pg_temp.id('comptoir')) $$, 'P0002', 'Écran introuvable',
  'Bruno n''y a pas accès');

select * from finish();
rollback;

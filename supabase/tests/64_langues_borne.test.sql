-- Tests des langues de la borne (R17.24).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(6);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'ben@test.local', '{"prenom":"Ben"}');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;
update public.restaurants set presence_marketplace = 'vitrine';
create temporary table resto as select id, slug from public.restaurants;
grant select on resto to anon, authenticated;

set local role anon;
select is(public.reglages_borne((select slug from resto), null) -> 'langues', 'null'::jsonb,
  'Pas encore réglées : l''application choisit');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000002"}';
update public.parametres_restaurants set langues_borne = array['en'];
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select is((select langues_borne from public.parametres_restaurants where restaurant_id = (select id from resto)), null,
  'Un autre compte ne change pas les langues');
select throws_ok($$ update public.parametres_restaurants set langues_borne = '{}' where restaurant_id = (select id from resto) $$,
  '23514', null, 'Au moins une langue');
select throws_ok($$ update public.parametres_restaurants set langues_borne = '{"<b>"}' where restaurant_id = (select id from resto) $$,
  '23514', null, 'Seulement des codes de langue');
select lives_ok($$ update public.parametres_restaurants set langues_borne = '{fr,wo}' where restaurant_id = (select id from resto) $$,
  'Le propriétaire choisit les langues');

set local role anon;
select is(public.reglages_borne((select slug from resto), null) -> 'langues', '["fr", "wo"]'::jsonb, 'La borne reçoit les langues choisies');

select * from finish();
rollback;

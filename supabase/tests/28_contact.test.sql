begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(8);

set local role anon;
select throws_ok($$ select * from public.envois_contact $$, '42501', null,
  'Le journal des envois n''est pas lisible directement');
select throws_ok($$ select public.noter_envoi_contact('pas-un-email', 'client') $$, '22023', null,
  'Adresse invalide refusée');
select throws_ok($$ select public.noter_envoi_contact('awa@test.local', 'autre') $$, '22023', null,
  'Objet inconnu refusé');
select lives_ok($$ select public.noter_envoi_contact(' Awa@Test.local ', 'client') $$, 'Premier envoi accepté');
select lives_ok($$ select public.noter_envoi_contact('awa@test.local', 'commande') $$, 'Deuxième envoi accepté');
select lives_ok($$ select public.noter_envoi_contact('awa@test.local', 'restaurant') $$, 'Troisième envoi accepté');
select throws_ok($$ select public.noter_envoi_contact('awa@test.local', 'candidature') $$, '54000', null,
  'Quatrième envoi du jour refusé');
reset role;

select is((select count(*)::int from public.envois_contact where email = 'awa@test.local'), 3,
  'Adresse enregistrée en minuscules, trois envois');

select * from finish();
rollback;

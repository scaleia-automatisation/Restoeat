-- Tests : inscription par code envoyé par e-mail (R17.7).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(16);

insert into auth.users (id, email, raw_user_meta_data) values
  ('cccccccc-0000-0000-0000-000000000003', 'deja@test.local', '{"prenom":"Deja"}');

-- Serveur uniquement : ni le navigateur ni un compte connecté n'y accèdent.
set local role anon;
select throws_ok($$ select public.creer_inscription_en_attente(
    'awa@test.local', 'Awa', 'Ndiaye', '+221 77 123 45 67', 'client', '2026-12') $$,
  '42501', null, 'Un visiteur ne peut pas créer de code lui-même');
select throws_ok('select * from public.inscriptions_en_attente', '42501', null,
  'Les demandes ne sont pas lisibles depuis le navigateur');
reset role;
set local role authenticated;
select throws_ok($$ select public.valider_code_inscription(gen_random_uuid(), '123456') $$,
  '42501', null, 'Un compte connecté ne peut pas valider un code d''inscription');
reset role;

create temporary table demandes (qui text primary key, reponse jsonb);
insert into demandes values ('awa', public.creer_inscription_en_attente(
  ' Awa@Test.local ', 'Awa', 'Ndiaye', '+221 77 123 45 67', 'client', '2026-12'));
insert into demandes values ('deja', public.creer_inscription_en_attente(
  'deja@test.local', 'Deja', 'Inscrit', '+225 07 00 00 00 00', 'client', '2026-12'));

select matches((select reponse ->> 'code' from demandes where qui = 'awa'), '^[0-9]{6}$',
  'Le code a 6 chiffres');
select is((select email from public.inscriptions_en_attente
           where id = (select (reponse ->> 'id')::uuid from demandes where qui = 'awa')),
  'awa@test.local', 'L''adresse est enregistrée en minuscules');
select isnt((select code_empreinte from public.inscriptions_en_attente where email = 'awa@test.local'),
  (select reponse ->> 'code' from demandes where qui = 'awa'), 'Seule l''empreinte est conservée');
select is((select (reponse ->> 'compte_existant')::boolean from demandes where qui = 'deja'), true,
  'Une adresse déjà inscrite est repérée');
select is(public.creer_inscription_en_attente(
    'awa@test.local', 'Awa', 'Ndiaye', '+221 77 123 45 67', 'client', '2026-12'),
  null, 'Pas de nouveau code dans les 30 secondes');
select is((public.lire_inscription_en_attente(
    (select (reponse ->> 'id')::uuid from demandes where qui = 'awa')) ->> 'email'),
  'awa@test.local', 'La demande en cours se relit côté serveur');

-- Validation
select is(public.valider_code_inscription(
    (select (reponse ->> 'id')::uuid from demandes where qui = 'awa'),
    case (select reponse ->> 'code' from demandes where qui = 'awa') when '000000' then '111111' else '000000' end)
  ->> 'statut', 'incorrect', 'Un mauvais code est refusé');
select is(public.valider_code_inscription(
    (select (reponse ->> 'id')::uuid from demandes where qui = 'deja'),
    (select reponse ->> 'code' from demandes where qui = 'deja')) ->> 'statut',
  'incorrect', 'Une adresse déjà inscrite ne peut pas créer un second compte');
select is(public.valider_code_inscription(
    (select (reponse ->> 'id')::uuid from demandes where qui = 'awa'),
    (select reponse ->> 'code' from demandes where qui = 'awa')) ->> 'telephone',
  '+221 77 123 45 67', 'Le bon code est accepté et rend les informations du compte');
select is(public.valider_code_inscription(
    (select (reponse ->> 'id')::uuid from demandes where qui = 'awa'),
    (select reponse ->> 'code' from demandes where qui = 'awa')) ->> 'statut',
  'aucun_code', 'Un code ne sert qu''une fois');

-- Cinq essais au plus
insert into demandes values ('bloc', public.creer_inscription_en_attente(
  'bloc@test.local', 'Bloc', 'Test', '+237 6 00 00 00 00', 'personnel', null));
select public.valider_code_inscription((select (reponse ->> 'id')::uuid from demandes where qui = 'bloc'), 'xxxxxx')
from generate_series(1, 4);
select is(public.valider_code_inscription(
    (select (reponse ->> 'id')::uuid from demandes where qui = 'bloc'), 'xxxxxx') ->> 'statut',
  'bloque', 'Au cinquième essai faux, le code est bloqué');
select is(public.valider_code_inscription(
    (select (reponse ->> 'id')::uuid from demandes where qui = 'bloc'),
    (select reponse ->> 'code' from demandes where qui = 'bloc')) ->> 'statut',
  'bloque', 'Même le bon code est refusé une fois bloqué');

-- Le profil reprend le téléphone saisi
insert into auth.users (id, email, raw_user_meta_data) values
  ('dddddddd-0000-0000-0000-000000000004', 'tel@test.local',
   '{"prenom":"Tel","nom":"Test","telephone":"+228 90 00 00 00","type":"client"}');
select is((select telephone from public.utilisateurs where id = 'dddddddd-0000-0000-0000-000000000004'),
  '+228 90 00 00 00', 'Le profil reprend le téléphone de l''inscription');

select * from finish();
rollback;

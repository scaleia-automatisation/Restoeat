-- Tests : double authentification par code envoyé par e-mail (remplace l'application TOTP).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(21);

insert into auth.users (id, email, raw_user_meta_data) values
  ('eeeeeeee-0000-0000-0000-000000000005', 'admin@test.local', '{"prenom":"Admin"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'bruno@test.local', '{"prenom":"Bruno"}');
insert into public.utilisateurs_roles (utilisateur_id, role)
values ('eeeeeeee-0000-0000-0000-000000000005', 'super_admin');
-- Deux sessions de connexion pour l'admin, une pour Bruno.
insert into auth.sessions (id, user_id) values
  ('a1a1a1a1-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000005'),
  ('a2a2a2a2-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-000000000005'),
  ('b1b1b1b1-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000002');

-- ---------------------------------------------------------------------------
-- Création des codes : serveur uniquement
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000005","session_id":"a1a1a1a1-0000-0000-0000-000000000001"}';
select throws_ok($$ select public.creer_code_double_authentification(
    'eeeeeeee-0000-0000-0000-000000000005', 'a1a1a1a1-0000-0000-0000-000000000001') $$,
  '42501', null, 'Un utilisateur connecté ne peut pas obtenir un code sans passer par l''e-mail');
select throws_ok('select * from public.codes_double_authentification', '42501', null,
  'Les codes ne sont pas lisibles depuis le navigateur');
select throws_ok('select * from public.sessions_double_authentification', '42501', null,
  'Les sessions validées ne sont pas lisibles depuis le navigateur');
reset role;

select throws_ok($$ select public.creer_code_double_authentification(
    'bbbbbbbb-0000-0000-0000-000000000002', 'a1a1a1a1-0000-0000-0000-000000000001') $$,
  '42501', null, 'Un code ne peut pas être créé pour la session d''un autre utilisateur');

create temporary table codes (qui text primary key, code text);
grant select on codes to authenticated;
insert into codes values ('admin', public.creer_code_double_authentification(
  'eeeeeeee-0000-0000-0000-000000000005', 'a1a1a1a1-0000-0000-0000-000000000001'));
insert into codes values ('bruno', public.creer_code_double_authentification(
  'bbbbbbbb-0000-0000-0000-000000000002', 'b1b1b1b1-0000-0000-0000-000000000001'));

select matches((select code from codes where qui = 'admin'), '^[0-9]{6}$', 'Le code a 6 chiffres');
select isnt((select code_empreinte from public.codes_double_authentification
             where session_id = 'a1a1a1a1-0000-0000-0000-000000000001'),
  (select code from codes where qui = 'admin'), 'Seule l''empreinte du code est conservée');
select is(public.creer_code_double_authentification(
    'eeeeeeee-0000-0000-0000-000000000005', 'a1a1a1a1-0000-0000-0000-000000000001'),
  null, 'Pas de nouveau code dans les 30 secondes');

-- ---------------------------------------------------------------------------
-- Validation par l'admin
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000005","session_id":"a1a1a1a1-0000-0000-0000-000000000001"}';
select is(public.code_double_authentification_en_cours(), true, 'Un code est en cours');
select is(prive.est_super_admin(), false, 'Avant le code, pas de droits Super Admin');
select is(public.valider_code_double_authentification(
    case (select code from codes where qui = 'admin') when '000000' then '111111' else '000000' end),
  'incorrect', 'Un mauvais code est refusé');

-- L'autre session de l'admin ne peut pas utiliser ce code.
set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000005","session_id":"a2a2a2a2-0000-0000-0000-000000000002"}';
select is(public.valider_code_double_authentification((select code from codes where qui = 'admin')),
  'aucun_code', 'Le code ne vaut que pour la session qui l''a demandé');

set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000005","session_id":"a1a1a1a1-0000-0000-0000-000000000001"}';
select is(public.valider_code_double_authentification((select code from codes where qui = 'admin')),
  'ok', 'Le bon code est accepté');
select is(public.double_authentification_validee(), true, 'La session est validée');
select is(prive.est_super_admin(), true, 'Le Super Admin a ses droits');
select is(public.valider_code_double_authentification((select code from codes where qui = 'admin')),
  'aucun_code', 'Un code ne sert qu''une fois');

set local request.jwt.claims = '{"sub":"eeeeeeee-0000-0000-0000-000000000005","session_id":"a2a2a2a2-0000-0000-0000-000000000002"}';
select is(prive.est_super_admin(), false, 'Une autre session reste sans droits');
reset role;

-- La déconnexion supprime la session : la validation disparaît avec elle.
delete from auth.sessions where id = 'a1a1a1a1-0000-0000-0000-000000000001';
select is((select count(*)::int from public.sessions_double_authentification), 0,
  'La déconnexion efface la validation');

-- ---------------------------------------------------------------------------
-- Bruno : code expiré, puis bloqué après 5 essais
-- ---------------------------------------------------------------------------
update public.codes_double_authentification set expire_le = now() - interval '1 second'
where session_id = 'b1b1b1b1-0000-0000-0000-000000000001';
set local role authenticated;
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","session_id":"b1b1b1b1-0000-0000-0000-000000000001"}';
select is(public.valider_code_double_authentification((select code from codes where qui = 'bruno')),
  'expire', 'Un code expiré est refusé');
select is(public.code_double_authentification_en_cours(), false, 'Plus de code en cours');
reset role;

update public.codes_double_authentification set expire_le = now() + interval '10 minutes', tentatives = 4
where session_id = 'b1b1b1b1-0000-0000-0000-000000000001';
set local role authenticated;
select is(public.valider_code_double_authentification(
    case (select code from codes where qui = 'bruno') when '000000' then '111111' else '000000' end),
  'bloque', 'Au cinquième essai faux, le code est bloqué');
select is(public.valider_code_double_authentification((select code from codes where qui = 'bruno')),
  'bloque', 'Même le bon code ne passe plus');
reset role;

select * from finish();
rollback;

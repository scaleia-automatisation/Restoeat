-- =============================================================================
-- Double authentification par code envoyé par e-mail (remplace l'application TOTP)
-- -----------------------------------------------------------------------------
-- - codes_double_authentification : codes à usage unique (empreinte seulement), 10 minutes,
--   5 essais au plus, liés à une session de connexion.
-- - sessions_double_authentification : sessions dont le code a été validé. La ligne disparaît
--   avec la session (déconnexion), il faut alors un nouveau code.
-- - prive.est_super_admin() exige désormais une session validée par code e-mail
--   (au lieu du niveau « aal2 » donné par une application d'authentification).
-- =============================================================================

create table public.codes_double_authentification (
  id uuid primary key default gen_random_uuid(),
  utilisateur_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid not null references auth.sessions (id) on delete cascade,
  -- SHA-256 du code et de la session : le code en clair n'est jamais conservé.
  code_empreinte text not null,
  tentatives smallint not null default 0,
  expire_le timestamptz not null,
  utilise_le timestamptz,
  cree_le timestamptz not null default now()
);

create index codes_double_authentification_session
  on public.codes_double_authentification (session_id, cree_le desc);
create index codes_double_authentification_utilisateur
  on public.codes_double_authentification (utilisateur_id, cree_le desc);

comment on table public.codes_double_authentification is
  'Codes de double authentification envoyés par e-mail (empreintes). Serveur uniquement.';

create table public.sessions_double_authentification (
  session_id uuid primary key references auth.sessions (id) on delete cascade,
  utilisateur_id uuid not null references auth.users (id) on delete cascade,
  validee_le timestamptz not null default now()
);

create index sessions_double_authentification_utilisateur
  on public.sessions_double_authentification (utilisateur_id);

comment on table public.sessions_double_authentification is
  'Sessions de connexion dont la double authentification par e-mail a été validée. Serveur uniquement.';

-- Aucune politique : ni le navigateur ni les utilisateurs connectés n'y accèdent directement.
alter table public.codes_double_authentification enable row level security;
alter table public.sessions_double_authentification enable row level security;
revoke all on public.codes_double_authentification from anon, authenticated;
revoke all on public.sessions_double_authentification from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Session en cours
-- -----------------------------------------------------------------------------
create or replace function prive.session_en_cours()
returns uuid
language sql
stable
set search_path = ''
as $$
  select nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
$$;

-- Vrai si la session de connexion en cours a validé un code de double authentification.
create or replace function prive.double_authentification_validee()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.sessions_double_authentification s
    where s.session_id = prive.session_en_cours()
      and s.utilisateur_id = (select auth.uid())
  );
$$;

-- Super Admin : rôle attribué ET code de double authentification validé pendant cette session.
create or replace function prive.est_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select prive.a_role_plateforme('super_admin')
     and prive.double_authentification_validee();
$$;

revoke execute on function prive.session_en_cours() from public;
revoke execute on function prive.double_authentification_validee() from public;
grant execute on function prive.session_en_cours() to authenticated, service_role;
grant execute on function prive.double_authentification_validee() to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Création d'un code (serveur uniquement : le code part par e-mail, jamais vers le navigateur)
-- Renvoie le code en clair, ou null si trop de codes ont été demandés récemment.
-- -----------------------------------------------------------------------------
create or replace function public.creer_code_double_authentification(
  utilisateur uuid,
  session uuid
)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  code text;
begin
  if not exists (select 1 from auth.sessions s where s.id = session and s.user_id = utilisateur) then
    raise exception 'Session inconnue' using errcode = '42501';
  end if;

  -- Au plus 5 codes par quart d'heure, et un code toutes les 30 secondes.
  if (select count(*) from public.codes_double_authentification c
      where c.utilisateur_id = utilisateur and c.cree_le > now() - interval '15 minutes') >= 5
     or exists (select 1 from public.codes_double_authentification c
                where c.utilisateur_id = utilisateur and c.cree_le > now() - interval '30 seconds') then
    return null;
  end if;

  -- 6 chiffres tirés d'un UUID aléatoire (générateur cryptographique de PostgreSQL).
  code := lpad(
    ((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint) % 1000000)::text,
    6, '0');

  -- Un seul code valable à la fois par session.
  delete from public.codes_double_authentification c
  where c.session_id = session and c.utilise_le is null;

  insert into public.codes_double_authentification (utilisateur_id, session_id, code_empreinte, expire_le)
  values (
    utilisateur,
    session,
    encode(sha256(convert_to(code || ':' || session::text, 'UTF8')), 'hex'),
    now() + interval '10 minutes'
  );

  -- Ménage : codes de plus d'un jour.
  delete from public.codes_double_authentification c where c.cree_le < now() - interval '1 day';
  return code;
end;
$$;

revoke execute on function public.creer_code_double_authentification(uuid, uuid) from public, anon, authenticated;
grant execute on function public.creer_code_double_authentification(uuid, uuid) to service_role;

-- -----------------------------------------------------------------------------
-- Validation du code saisi, pour la session en cours.
-- Résultat : ok, incorrect, expire, bloque, aucun_code.
-- -----------------------------------------------------------------------------
create or replace function public.valider_code_double_authentification(code_saisi text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  session uuid := prive.session_en_cours();
  utilisateur uuid := (select auth.uid());
  ligne public.codes_double_authentification;
begin
  if session is null or utilisateur is null then
    return 'aucun_code';
  end if;

  select * into ligne
  from public.codes_double_authentification c
  where c.session_id = session and c.utilisateur_id = utilisateur and c.utilise_le is null
  order by c.cree_le desc
  limit 1
  for update;

  if not found then
    return 'aucun_code';
  end if;
  if ligne.tentatives >= 5 then
    return 'bloque';
  end if;
  if ligne.expire_le < now() then
    return 'expire';
  end if;

  if ligne.code_empreinte <> encode(
       sha256(convert_to(coalesce(trim(code_saisi), '') || ':' || session::text, 'UTF8')), 'hex') then
    update public.codes_double_authentification
    set tentatives = tentatives + 1
    where id = ligne.id;
    return case when ligne.tentatives + 1 >= 5 then 'bloque' else 'incorrect' end;
  end if;

  update public.codes_double_authentification set utilise_le = now() where id = ligne.id;
  insert into public.sessions_double_authentification (session_id, utilisateur_id)
  values (session, utilisateur)
  on conflict (session_id) do nothing;
  return 'ok';
end;
$$;

-- Vrai si la session en cours a un code encore utilisable (pour afficher le bon écran).
create or replace function public.code_double_authentification_en_cours()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.codes_double_authentification c
    where c.session_id = prive.session_en_cours()
      and c.utilisateur_id = (select auth.uid())
      and c.utilise_le is null
      and c.tentatives < 5
      and c.expire_le > now()
  );
$$;

-- État de la session en cours, pour l'application.
create or replace function public.double_authentification_validee()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select prive.double_authentification_validee();
$$;

revoke execute on function public.valider_code_double_authentification(text) from public, anon;
revoke execute on function public.code_double_authentification_en_cours() from public, anon;
revoke execute on function public.double_authentification_validee() from public, anon;
grant execute on function public.valider_code_double_authentification(text) to authenticated;
grant execute on function public.code_double_authentification_en_cours() to authenticated;
grant execute on function public.double_authentification_validee() to authenticated;

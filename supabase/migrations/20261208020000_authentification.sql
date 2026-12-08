-- =============================================================================
-- Bloc B1 : authentification
-- - utilisateurs : profil lié à auth.users, créé automatiquement à l'inscription
-- - utilisateurs_roles : rôles plateforme et organisation (attribués côté serveur uniquement)
-- - journaux_activite : journal des actions sensibles, en ajout seul
-- - tentatives_connexion : limitation des tentatives de connexion
-- - fonctions de sécurité : prive.est_super_admin(), prive.a_role_plateforme()
-- =============================================================================

create type public.type_utilisateur as enum ('personnel', 'client', 'appareil');

create type public.role_utilisateur as enum (
  'super_admin',
  'support_plateforme',
  'proprietaire_organisation',
  'gestionnaire_organisation'
);

create type public.type_acteur as enum ('utilisateur', 'super_admin', 'support', 'appareil', 'systeme');

-- -----------------------------------------------------------------------------
-- utilisateurs
-- -----------------------------------------------------------------------------
create table public.utilisateurs (
  id uuid primary key references auth.users (id) on delete cascade,
  prenom text not null default '' check (char_length(prenom) <= 80),
  nom text not null default '' check (char_length(nom) <= 80),
  -- Identifiant de connexion pour les employés sans e-mail (créés au bloc B5).
  identifiant text check (identifiant ~ '^[a-z0-9][a-z0-9._-]{2,39}$'),
  telephone text check (char_length(telephone) <= 30),
  type public.type_utilisateur not null default 'personnel',
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now()
);

create unique index utilisateurs_identifiant_unique on public.utilisateurs (identifiant)
  where identifiant is not null;

comment on table public.utilisateurs is 'Profil de chaque compte (personnel, client ou appareil).';

create trigger utilisateurs_maj_le before update on public.utilisateurs
  for each row execute function prive.definir_maj_le();

alter table public.utilisateurs enable row level security;

-- -----------------------------------------------------------------------------
-- utilisateurs_roles
-- -----------------------------------------------------------------------------
create table public.utilisateurs_roles (
  id uuid primary key default gen_random_uuid(),
  utilisateur_id uuid not null references public.utilisateurs (id) on delete cascade,
  role public.role_utilisateur not null,
  -- Obligatoire pour les rôles d'organisation (clé étrangère ajoutée au bloc B2).
  organisation_id uuid,
  cree_le timestamptz not null default now(),
  constraint utilisateurs_roles_organisation_coherente check (
    (role in ('super_admin', 'support_plateforme') and organisation_id is null)
    or (role in ('proprietaire_organisation', 'gestionnaire_organisation') and organisation_id is not null)
  )
);

create unique index utilisateurs_roles_unique
  on public.utilisateurs_roles (utilisateur_id, role, coalesce(organisation_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index utilisateurs_roles_utilisateur on public.utilisateurs_roles (utilisateur_id);

comment on table public.utilisateurs_roles is
  'Rôles hors restaurant. Écriture réservée au serveur (clé secrète), jamais au navigateur.';

alter table public.utilisateurs_roles enable row level security;

-- -----------------------------------------------------------------------------
-- journaux_activite (ajout seul)
-- -----------------------------------------------------------------------------
create table public.journaux_activite (
  id bigint generated always as identity primary key,
  restaurant_id uuid,
  organisation_id uuid,
  acteur_id uuid,
  acteur_type public.type_acteur not null,
  acces_support_id uuid,
  action text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  cible_table text,
  cible_id uuid,
  details jsonb not null default '{}'::jsonb,
  adresse_ip inet,
  cree_le timestamptz not null default now()
);

create index journaux_activite_cree_le on public.journaux_activite (cree_le desc);
create index journaux_activite_acteur on public.journaux_activite (acteur_id, cree_le desc);
create index journaux_activite_restaurant on public.journaux_activite (restaurant_id, cree_le desc)
  where restaurant_id is not null;

comment on table public.journaux_activite is
  'Journal des actions sensibles. Ajout seul : aucune modification ni suppression, même par le serveur.';

alter table public.journaux_activite enable row level security;

-- Interdit toute modification ou suppression, y compris avec la clé secrète.
create or replace function prive.refuser_modification()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Table en ajout seul : % interdit sur %', tg_op, tg_table_name
    using errcode = 'insufficient_privilege';
end;
$$;

create trigger journaux_activite_ajout_seul
  before update or delete on public.journaux_activite
  for each row execute function prive.refuser_modification();

-- -----------------------------------------------------------------------------
-- tentatives_connexion (limitation des tentatives)
-- -----------------------------------------------------------------------------
create table public.tentatives_connexion (
  id bigint generated always as identity primary key,
  -- Empreinte SHA-256 de l'e-mail ou de l'identifiant saisi : la valeur en clair n'est pas conservée.
  cle_empreinte text not null,
  adresse_ip inet,
  reussie boolean not null,
  cree_le timestamptz not null default now()
);

create index tentatives_connexion_cle on public.tentatives_connexion (cle_empreinte, cree_le desc);
create index tentatives_connexion_ip on public.tentatives_connexion (adresse_ip, cree_le desc);

comment on table public.tentatives_connexion is
  'Tentatives de connexion récentes, utilisées pour bloquer les essais répétés. Serveur uniquement.';

alter table public.tentatives_connexion enable row level security;

-- -----------------------------------------------------------------------------
-- Fonctions de sécurité
-- -----------------------------------------------------------------------------
create or replace function prive.a_role_plateforme(role_demande public.role_utilisateur)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.utilisateurs_roles ur
    where ur.utilisateur_id = (select auth.uid())
      and ur.role = role_demande
  );
$$;

-- Super Admin : rôle attribué ET double authentification validée pendant cette session (aal2).
create or replace function prive.est_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select prive.a_role_plateforme('super_admin')
     and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2';
$$;

revoke execute on function prive.a_role_plateforme(public.role_utilisateur) from public;
revoke execute on function prive.est_super_admin() from public;
grant execute on function prive.a_role_plateforme(public.role_utilisateur) to authenticated, service_role;
grant execute on function prive.est_super_admin() to authenticated, service_role;
grant usage on schema prive to authenticated;
-- L'usage du schéma permet d'appeler les seules fonctions explicitement autorisées ci-dessus,
-- nécessaires aux politiques RLS. Aucune table n'existe dans ce schéma.

-- -----------------------------------------------------------------------------
-- Création automatique du profil à l'inscription
-- -----------------------------------------------------------------------------
create or replace function prive.creer_profil_utilisateur()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.utilisateurs (id, prenom, nom, type)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'prenom', ''), 80),
    left(coalesce(new.raw_user_meta_data ->> 'nom', ''), 80),
    -- Le type « client » peut être demandé à l'inscription ; « appareil » est réservé au serveur.
    case when new.raw_user_meta_data ->> 'type' = 'client' then 'client'::public.type_utilisateur
         else 'personnel'::public.type_utilisateur end
  );
  return new;
end;
$$;

create trigger creer_profil_apres_inscription
  after insert on auth.users
  for each row execute function prive.creer_profil_utilisateur();

-- -----------------------------------------------------------------------------
-- Politiques RLS
-- -----------------------------------------------------------------------------
-- utilisateurs : chacun lit son profil ; le Super Admin (avec double authentification) lit tout.
create policy utilisateurs_lecture on public.utilisateurs for select to authenticated
  using (id = (select auth.uid()) or (select prive.est_super_admin()));

-- Chacun modifie son propre profil, limité aux colonnes autorisées ci-dessous.
create policy utilisateurs_modification on public.utilisateurs for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

revoke all on public.utilisateurs from anon, authenticated;
grant select on public.utilisateurs to authenticated;
grant update (prenom, nom, telephone) on public.utilisateurs to authenticated;

-- utilisateurs_roles : chacun voit ses propres rôles ; le Super Admin voit tout. Aucune écriture.
create policy utilisateurs_roles_lecture on public.utilisateurs_roles for select to authenticated
  using (utilisateur_id = (select auth.uid()) or (select prive.est_super_admin()));

revoke all on public.utilisateurs_roles from anon, authenticated;
grant select on public.utilisateurs_roles to authenticated;

-- journaux_activite : lecture par le Super Admin uniquement (les restaurants verront les leurs au bloc B3).
create policy journaux_activite_lecture on public.journaux_activite for select to authenticated
  using ((select prive.est_super_admin()));

revoke all on public.journaux_activite from anon, authenticated;
grant select on public.journaux_activite to authenticated;

-- tentatives_connexion : aucun accès hors serveur.
revoke all on public.tentatives_connexion from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Fonctions serveur (clé secrète uniquement)
-- -----------------------------------------------------------------------------
-- Retrouve l'e-mail de connexion associé à un identifiant (employés sans e-mail).
create or replace function public.email_pour_identifiant(identifiant_saisi text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select au.email
  from public.utilisateurs u
  join auth.users au on au.id = u.id
  where u.identifiant = lower(identifiant_saisi)
  limit 1;
$$;

revoke execute on function public.email_pour_identifiant(text) from public, anon, authenticated;
grant execute on function public.email_pour_identifiant(text) to service_role;

-- Nombre d'échecs récents pour une clé ou une adresse IP.
create or replace function public.echecs_connexion_recents(
  cle text,
  ip inet,
  depuis interval default interval '15 minutes'
)
returns table (echecs_cle integer, echecs_ip integer)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*)::int from public.tentatives_connexion t
      where t.cle_empreinte = cle and not t.reussie and t.cree_le > now() - depuis),
    (select count(*)::int from public.tentatives_connexion t
      where ip is not null and t.adresse_ip = ip and not t.reussie and t.cree_le > now() - depuis);
$$;

revoke execute on function public.echecs_connexion_recents(text, inet, interval) from public, anon, authenticated;
grant execute on function public.echecs_connexion_recents(text, inet, interval) to service_role;

grant select, insert on public.tentatives_connexion to service_role;
grant select, insert on public.journaux_activite to service_role;
grant select, insert, update, delete on public.utilisateurs_roles to service_role;
grant select, update on public.utilisateurs to service_role;

-- =============================================================================
-- Bloc B3 : Super Admin
-- Accès support temporaire et tracé, paramètres de la plateforme, vues d'administration.
-- Toutes les fonctions d'administration exigent prive.est_super_admin() (rôle + double authentification).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Accès support temporaire
-- -----------------------------------------------------------------------------
create type public.mode_acces_support as enum ('lecture', 'intervention');

create table public.acces_support (
  id uuid primary key default gen_random_uuid(),
  administrateur_id uuid not null references public.utilisateurs (id) on delete cascade,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  motif text not null check (char_length(btrim(motif)) between 5 and 300),
  mode public.mode_acces_support not null default 'lecture',
  debut timestamptz not null default now(),
  fin timestamptz not null,
  revoque_le timestamptz,
  constraint acces_support_duree check (fin > debut and fin <= debut + interval '2 hours')
);

create index acces_support_administrateur_idx on public.acces_support (administrateur_id, restaurant_id, fin desc);
create index acces_support_restaurant_idx on public.acces_support (restaurant_id, debut desc);

alter table public.acces_support enable row level security;

create policy acces_support_lecture on public.acces_support for select to authenticated
  using ((select prive.est_super_admin()));

revoke all on public.acces_support from anon, authenticated;
grant select on public.acces_support to authenticated;
grant select on public.acces_support to service_role;

-- Accès support en cours de l'utilisateur connecté pour ce restaurant (null s'il n'y en a pas).
create or replace function prive.acces_support_actif(restaurant uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.id
  from public.acces_support a
  where a.restaurant_id = restaurant
    and a.administrateur_id = (select auth.uid())
    and a.revoque_le is null
    and now() >= a.debut and now() < a.fin
    and prive.est_super_admin()
  order by a.fin desc
  limit 1;
$$;

revoke execute on function prive.acces_support_actif(uuid) from public;
grant execute on function prive.acces_support_actif(uuid) to authenticated, service_role;

-- Les restaurants accessibles incluent ceux ouverts par un accès support en cours (même suspendus,
-- pour pouvoir intervenir), jamais les restaurants résiliés.
create or replace function prive.restaurants_accessibles()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select r.id
  from public.restaurants r
  where (
      r.statut in ('actif', 'paiement_en_retard')
      and (
        exists (
          select 1 from public.employes e
          where e.restaurant_id = r.id and e.utilisateur_id = (select auth.uid()) and e.actif
        )
        or exists (
          select 1 from public.utilisateurs_roles ur
          where ur.utilisateur_id = (select auth.uid())
            and ur.organisation_id = r.organisation_id
            and ur.role in ('proprietaire_organisation', 'gestionnaire_organisation')
        )
      )
    )
    or (r.statut <> 'resilie' and prive.acces_support_actif(r.id) is not null);
$$;

-- Permissions : en mode « intervention », l'accès support donne tous les droits ; en « lecture », aucun.
create or replace function prive.a_permission(restaurant uuid, permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.restaurants r
    where r.id = restaurant
      and (
        (
          r.statut in ('actif', 'paiement_en_retard')
          and (
            -- Propriétaire de l'organisation : tous les droits sur ses restaurants.
            exists (
              select 1 from public.utilisateurs_roles ur
              where ur.utilisateur_id = (select auth.uid())
                and ur.organisation_id = r.organisation_id
                and ur.role = 'proprietaire_organisation'
            )
            or exists (
              select 1
              from public.employes e
              where e.restaurant_id = r.id
                and e.utilisateur_id = (select auth.uid())
                and e.actif
                and coalesce(
                  (select pe.accordee from public.permissions_employes pe
                    where pe.employe_id = e.id and pe.permission_code = permission),
                  exists (select 1 from public.roles_permissions rp
                    where rp.role_id = e.role_id and rp.permission_code = permission)
                )
            )
          )
        )
        or (
          r.statut <> 'resilie'
          and exists (
            select 1 from public.acces_support a
            where a.id = prive.acces_support_actif(r.id) and a.mode = 'intervention'
          )
        )
      )
  );
$$;

-- Ouvre un accès support (motif obligatoire, 2 heures au maximum). Renvoie son identifiant.
create or replace function public.ouvrir_acces_support(
  restaurant uuid,
  motif_acces text,
  mode_acces public.mode_acces_support,
  duree_minutes integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  administrateur uuid := (select auth.uid());
  nouvel_acces uuid;
  organisation uuid;
begin
  if not prive.est_super_admin() then
    raise exception 'Réservé au Super Admin avec double authentification' using errcode = '42501';
  end if;
  if duree_minutes is null or duree_minutes not between 5 and 120 then
    raise exception 'Durée invalide (5 à 120 minutes)' using errcode = '22023';
  end if;
  select r.organisation_id into organisation
  from public.restaurants r where r.id = restaurant and r.statut <> 'resilie';
  if organisation is null then
    raise exception 'Restaurant introuvable' using errcode = 'P0002';
  end if;

  -- Un seul accès en cours par administrateur et par restaurant.
  update public.acces_support set revoque_le = now()
  where administrateur_id = administrateur and restaurant_id = restaurant
    and revoque_le is null and fin > now();

  insert into public.acces_support (administrateur_id, restaurant_id, motif, mode, fin)
  values (administrateur, restaurant, btrim(motif_acces), mode_acces,
          now() + make_interval(mins => duree_minutes))
  returning id into nouvel_acces;

  insert into public.journaux_activite
    (restaurant_id, organisation_id, acteur_id, acteur_type, acces_support_id, action, cible_table, cible_id, details)
  values (restaurant, organisation, administrateur, 'super_admin', nouvel_acces, 'support.acces_ouvert',
          'acces_support', nouvel_acces,
          jsonb_build_object('mode', mode_acces, 'duree_minutes', duree_minutes, 'motif', btrim(motif_acces)));

  return nouvel_acces;
end;
$$;

-- Met fin à un accès support de l'administrateur connecté.
create or replace function public.fermer_acces_support(acces uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  restaurant uuid;
begin
  if not prive.est_super_admin() then
    raise exception 'Réservé au Super Admin avec double authentification' using errcode = '42501';
  end if;
  update public.acces_support set revoque_le = now()
  where id = acces and administrateur_id = (select auth.uid()) and revoque_le is null
  returning restaurant_id into restaurant;
  if restaurant is not null then
    insert into public.journaux_activite
      (restaurant_id, acteur_id, acteur_type, acces_support_id, action, cible_table, cible_id)
    values (restaurant, (select auth.uid()), 'super_admin', acces, 'support.acces_ferme', 'acces_support', acces);
  end if;
end;
$$;

-- Accès support en cours de l'administrateur connecté pour un restaurant (bandeau de l'espace restaurant).
create or replace function public.mon_acces_support(restaurant uuid)
returns table (id uuid, mode public.mode_acces_support, motif text, fin timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.mode, a.motif, a.fin
  from public.acces_support a
  where a.id = prive.acces_support_actif(restaurant);
$$;

revoke execute on function public.mon_acces_support(uuid) from public, anon;
grant execute on function public.mon_acces_support(uuid) to authenticated;

revoke execute on function public.ouvrir_acces_support(uuid, text, public.mode_acces_support, integer) from public, anon;
grant execute on function public.ouvrir_acces_support(uuid, text, public.mode_acces_support, integer) to authenticated;
revoke execute on function public.fermer_acces_support(uuid) from public, anon;
grant execute on function public.fermer_acces_support(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Paramètres de la plateforme (jamais de secret ici : les clés restent dans les variables d'environnement)
-- -----------------------------------------------------------------------------
create table public.parametres_plateforme (
  cle text primary key check (cle ~ '^[a-z_]+$'),
  valeur jsonb not null,
  maj_par uuid references public.utilisateurs (id) on delete set null,
  maj_le timestamptz not null default now()
);

create trigger parametres_plateforme_maj_le before update on public.parametres_plateforme
  for each row execute function prive.definir_maj_le();

alter table public.parametres_plateforme enable row level security;

-- Les coordonnées du support sont lisibles par tout utilisateur connecté (message de suspension).
create policy parametres_plateforme_lecture on public.parametres_plateforme for select to authenticated
  using (cle = 'contact_support' or (select prive.est_super_admin()));
create policy parametres_plateforme_modification on public.parametres_plateforme for update to authenticated
  using ((select prive.est_super_admin()))
  with check ((select prive.est_super_admin()));

revoke all on public.parametres_plateforme from anon, authenticated;
grant select on public.parametres_plateforme to authenticated;
grant update (valeur, maj_par) on public.parametres_plateforme to authenticated;
grant select, insert, update on public.parametres_plateforme to service_role;

insert into public.parametres_plateforme (cle, valeur) values
  ('contact_support', '{"nom": "Restoeat", "email": null, "telephone": null}'),
  ('delai_grace_jours', '7');

-- -----------------------------------------------------------------------------
-- Le Super Admin modifie les informations d'un restaurant (mêmes colonnes que le restaurant lui-même)
-- -----------------------------------------------------------------------------
create policy restaurants_modification_admin on public.restaurants for update to authenticated
  using ((select prive.est_super_admin()))
  with check ((select prive.est_super_admin()));

create policy parametres_modification_admin on public.parametres_restaurants for update to authenticated
  using ((select prive.est_super_admin()))
  with check ((select prive.est_super_admin()));

create policy parametres_lecture_admin on public.parametres_restaurants for select to authenticated
  using ((select prive.est_super_admin()));

-- -----------------------------------------------------------------------------
-- Vues d'administration
-- -----------------------------------------------------------------------------
create or replace function public.admin_statistiques()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not prive.est_super_admin() then
    raise exception 'Réservé au Super Admin avec double authentification' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'restaurants', (select count(*) from public.restaurants),
    'actifs', (select count(*) from public.restaurants where statut = 'actif'),
    'paiement_en_retard', (select count(*) from public.restaurants where statut = 'paiement_en_retard'),
    'suspendus', (select count(*) from public.restaurants where statut = 'suspendu'),
    'resilies', (select count(*) from public.restaurants where statut = 'resilie'),
    'nouveaux_30_jours', (select count(*) from public.restaurants where cree_le > now() - interval '30 days'),
    'organisations', (select count(*) from public.organisations),
    'utilisateurs', (select count(*) from public.utilisateurs where type = 'personnel'),
    'acces_support_en_cours', (select count(*) from public.acces_support
      where revoque_le is null and now() between debut and fin)
  );
end;
$$;

-- Utilisateurs de la plateforme avec leur e-mail (stocké par Supabase Auth, hors schéma public).
create or replace function public.admin_utilisateurs(
  recherche text default null,
  limite integer default 50,
  decalage integer default 0
)
returns table (
  id uuid,
  email text,
  prenom text,
  nom text,
  identifiant text,
  type public.type_utilisateur,
  roles text[],
  nombre_restaurants bigint,
  cree_le timestamptz,
  total bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  motif text := '%' || coalesce(nullif(btrim(recherche), ''), '') || '%';
begin
  if not prive.est_super_admin() then
    raise exception 'Réservé au Super Admin avec double authentification' using errcode = '42501';
  end if;
  return query
  select u.id, au.email::text, u.prenom, u.nom, u.identifiant, u.type,
         coalesce((select array_agg(ur.role::text order by ur.role) from public.utilisateurs_roles ur
                   where ur.utilisateur_id = u.id), '{}'),
         (select count(*) from public.employes e where e.utilisateur_id = u.id and e.actif),
         u.cree_le,
         count(*) over ()
  from public.utilisateurs u
  join auth.users au on au.id = u.id
  where au.email ilike motif or u.prenom ilike motif or u.nom ilike motif
     or coalesce(u.identifiant, '') ilike motif
  order by u.cree_le desc
  limit least(greatest(limite, 1), 200) offset greatest(decalage, 0);
end;
$$;

revoke execute on function public.admin_statistiques() from public, anon;
grant execute on function public.admin_statistiques() to authenticated;
revoke execute on function public.admin_utilisateurs(text, integer, integer) from public, anon;
grant execute on function public.admin_utilisateurs(text, integer, integer) to authenticated;

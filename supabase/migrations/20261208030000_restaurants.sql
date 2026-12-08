-- =============================================================================
-- Bloc B2 : organisations, restaurants, rôles, permissions, employés, isolation
-- Toute donnée d'un restaurant est protégée par prive.restaurants_accessibles()
-- et prive.a_permission(). Voir docs/SECURITY.md §2 et §3.
-- =============================================================================

create extension if not exists unaccent with schema extensions;

create type public.statut_restaurant as enum ('actif', 'paiement_en_retard', 'suspendu', 'resilie');
create type public.presence_marketplace as enum ('aucune', 'vitrine', 'commande');

-- -----------------------------------------------------------------------------
-- organisations
-- -----------------------------------------------------------------------------
create table public.organisations (
  id uuid primary key default gen_random_uuid(),
  nom text not null check (char_length(nom) between 1 and 120),
  logo_chemin text,
  catalogue_centralise boolean not null default false,
  surcharges_locales_autorisees boolean not null default true,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now()
);

create trigger organisations_maj_le before update on public.organisations
  for each row execute function prive.definir_maj_le();
alter table public.organisations enable row level security;

alter table public.utilisateurs_roles
  add constraint utilisateurs_roles_organisation_fk
  foreign key (organisation_id) references public.organisations (id) on delete cascade;

-- -----------------------------------------------------------------------------
-- restaurants
-- -----------------------------------------------------------------------------
create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete restrict,
  nom text not null check (char_length(nom) between 1 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  statut public.statut_restaurant not null default 'actif',
  motif_suspension text,
  raison_sociale text check (char_length(raison_sociale) <= 160),
  numero_entreprise text check (char_length(numero_entreprise) <= 40),
  numero_tva text check (char_length(numero_tva) <= 40),
  adresse text check (char_length(adresse) <= 200),
  code_postal text check (char_length(code_postal) <= 20),
  ville text check (char_length(ville) <= 100),
  pays text not null default 'SN' check (pays ~ '^[A-Z]{2}$'),
  latitude numeric(9, 6),
  longitude numeric(9, 6),
  telephone text check (char_length(telephone) <= 30),
  email_contact text check (char_length(email_contact) <= 254),
  devise text not null default 'XOF' check (devise in ('XOF', 'XAF', 'EUR', 'MAD')),
  fuseau_horaire text not null default 'Africa/Dakar',
  heure_debut_journee time not null default '04:00',
  logo_chemin text,
  couverture_chemin text,
  couleur_principale text check (couleur_principale ~ '^#[0-9a-fA-F]{6}$'),
  presence_marketplace public.presence_marketplace not null default 'aucune',
  commandes_en_ligne_fermees_jusqu_au timestamptz,
  cree_par uuid references public.utilisateurs (id) on delete set null,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now(),
  constraint restaurants_fuseau_valide check (fuseau_horaire ~ '^[A-Za-z_]+(/[A-Za-z_+-]+)*$')
);

create index restaurants_organisation on public.restaurants (organisation_id);
create trigger restaurants_maj_le before update on public.restaurants
  for each row execute function prive.definir_maj_le();
alter table public.restaurants enable row level security;

-- -----------------------------------------------------------------------------
-- parametres_restaurants (un par restaurant)
-- -----------------------------------------------------------------------------
create type public.politique_preparation as enum ('immediate', 'apres_paiement_partiel', 'apres_paiement_complet');
create type public.mode_sortie_commandes as enum ('impression', 'affichage', 'impression_et_affichage');

create table public.parametres_restaurants (
  restaurant_id uuid primary key references public.restaurants (id) on delete cascade,
  politique_preparation public.politique_preparation not null default 'immediate',
  mode_sortie_commandes public.mode_sortie_commandes not null default 'affichage',
  temps_preparation_defaut_minutes integer not null default 15 check (temps_preparation_defaut_minutes between 1 and 240),
  afficher_temps_estime_client boolean not null default true,
  commandes_programmees_actives boolean not null default false,
  delai_max_programmation_jours integer not null default 7 check (delai_max_programmation_jours between 0 and 60),
  chevalets_actifs boolean not null default false,
  tables_actives boolean not null default false,
  maj_le timestamptz not null default now()
);

create trigger parametres_restaurants_maj_le before update on public.parametres_restaurants
  for each row execute function prive.definir_maj_le();
alter table public.parametres_restaurants enable row level security;

-- -----------------------------------------------------------------------------
-- permissions, rôles, employés
-- -----------------------------------------------------------------------------
create table public.permissions (
  code text primary key check (code ~ '^[a-z_]+\.[a-z_]+$'),
  libelle text not null,
  module text not null
);
alter table public.permissions enable row level security;

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid references public.restaurants (id) on delete cascade,
  code text not null check (code ~ '^[a-z_]+$'),
  nom text not null check (char_length(nom) between 1 and 60),
  systeme boolean not null default false,
  niveau integer not null default 0,
  cree_le timestamptz not null default now(),
  constraint roles_systeme_sans_restaurant check (systeme = (restaurant_id is null))
);

create unique index roles_code_systeme on public.roles (code) where restaurant_id is null;
create unique index roles_code_restaurant on public.roles (restaurant_id, code) where restaurant_id is not null;
alter table public.roles enable row level security;

comment on column public.roles.niveau is
  'Rang hiérarchique : un employé ne peut attribuer qu''un rôle de niveau inférieur ou égal au sien.';

create table public.roles_permissions (
  role_id uuid not null references public.roles (id) on delete cascade,
  permission_code text not null references public.permissions (code) on delete cascade,
  primary key (role_id, permission_code)
);
alter table public.roles_permissions enable row level security;

create table public.employes (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  utilisateur_id uuid not null references public.utilisateurs (id) on delete cascade,
  role_id uuid not null references public.roles (id) on delete restrict,
  code_pin_hash text,
  actif boolean not null default true,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now(),
  unique (restaurant_id, utilisateur_id)
);

create index employes_utilisateur on public.employes (utilisateur_id) where actif;
create index employes_restaurant on public.employes (restaurant_id);
create trigger employes_maj_le before update on public.employes
  for each row execute function prive.definir_maj_le();
alter table public.employes enable row level security;

create table public.permissions_employes (
  employe_id uuid not null references public.employes (id) on delete cascade,
  permission_code text not null references public.permissions (code) on delete cascade,
  accordee boolean not null,
  primary key (employe_id, permission_code)
);
alter table public.permissions_employes enable row level security;

-- -----------------------------------------------------------------------------
-- Catalogue des permissions et rôles système
-- -----------------------------------------------------------------------------
insert into public.permissions (code, libelle, module) values
  ('tableau_de_bord.voir', 'Voir le tableau de bord', 'tableau_de_bord'),
  ('commandes.creer', 'Créer des commandes', 'commandes'),
  ('commandes.annuler', 'Annuler des commandes', 'commandes'),
  ('commandes.regrouper', 'Regrouper des commandes', 'commandes'),
  ('encaissements.enregistrer', 'Enregistrer des encaissements', 'caisse'),
  ('encaissements.corriger', 'Annuler, corriger, rembourser', 'caisse'),
  ('caisse.cloturer', 'Clôturer la caisse', 'caisse'),
  ('preparation.valider', 'Valider la préparation', 'cuisine'),
  ('preparation.corriger', 'Corriger une validation de préparation', 'cuisine'),
  ('catalogue.modifier', 'Modifier les produits et compositions', 'catalogue'),
  ('catalogue.rupture', 'Mettre en rupture', 'catalogue'),
  ('horaires.modifier', 'Modifier les horaires', 'horaires'),
  ('clients.gerer', 'Gérer les clients', 'clients'),
  ('employes.gerer', 'Gérer les employés et les rôles', 'employes'),
  ('materiel.gerer', 'Gérer les écrans et imprimantes', 'materiel'),
  ('statistiques.voir', 'Voir les statistiques', 'statistiques'),
  ('parametres.modifier', 'Modifier les paramètres et la marketplace', 'parametres'),
  ('abonnement.gerer', 'Gérer l''abonnement', 'abonnement');

insert into public.roles (code, nom, systeme, niveau) values
  ('proprietaire', 'Propriétaire', true, 100),
  ('administrateur_restaurant', 'Administrateur restaurant', true, 90),
  ('responsable', 'Responsable', true, 70),
  ('caissier', 'Caissier', true, 30),
  ('serveur', 'Serveur', true, 20),
  ('cuisinier', 'Cuisinier', true, 20),
  ('gestionnaire_carte', 'Gestionnaire de carte', true, 30);

insert into public.roles_permissions (role_id, permission_code)
select r.id, p.code
from public.roles r
cross join public.permissions p
where r.restaurant_id is null
  and (
    r.code = 'proprietaire'
    or (r.code = 'administrateur_restaurant' and p.code <> 'abonnement.gerer')
    or (r.code = 'responsable' and p.code in (
      'tableau_de_bord.voir', 'commandes.creer', 'commandes.annuler', 'commandes.regrouper',
      'encaissements.enregistrer', 'encaissements.corriger', 'caisse.cloturer',
      'preparation.valider', 'preparation.corriger', 'catalogue.modifier', 'catalogue.rupture',
      'horaires.modifier', 'clients.gerer', 'materiel.gerer', 'statistiques.voir'))
    or (r.code = 'caissier' and p.code in (
      'commandes.creer', 'encaissements.enregistrer', 'commandes.regrouper', 'catalogue.rupture', 'clients.gerer'))
    or (r.code = 'serveur' and p.code in ('commandes.creer', 'catalogue.rupture', 'clients.gerer'))
    or (r.code = 'cuisinier' and p.code in ('preparation.valider', 'catalogue.rupture'))
    or (r.code = 'gestionnaire_carte' and p.code in ('catalogue.modifier', 'catalogue.rupture'))
  );

-- -----------------------------------------------------------------------------
-- Fonctions de sécurité
-- -----------------------------------------------------------------------------
-- Restaurants auxquels l'utilisateur connecté a accès, hors restaurants suspendus ou résiliés.
create or replace function prive.restaurants_accessibles()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select r.id
  from public.restaurants r
  where r.statut in ('actif', 'paiement_en_retard')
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
    );
$$;

-- Vrai si l'utilisateur connecté a la permission dans ce restaurant (non suspendu).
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
      and r.statut in ('actif', 'paiement_en_retard')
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
  );
$$;

revoke execute on function prive.restaurants_accessibles() from public;
revoke execute on function prive.a_permission(uuid, text) from public;
grant execute on function prive.restaurants_accessibles() to authenticated, service_role;
grant execute on function prive.a_permission(uuid, text) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Politiques RLS
-- -----------------------------------------------------------------------------
-- organisations : visibles si l'utilisateur accède à l'un de leurs restaurants ou a un rôle d'organisation.
create policy organisations_lecture on public.organisations for select to authenticated
  using (
    exists (select 1 from public.restaurants r
      where r.organisation_id = organisations.id and r.id in (select prive.restaurants_accessibles()))
    or exists (select 1 from public.utilisateurs_roles ur
      where ur.utilisateur_id = (select auth.uid()) and ur.organisation_id = organisations.id)
    or (select prive.est_super_admin())
  );
create policy organisations_modification on public.organisations for update to authenticated
  using (exists (select 1 from public.utilisateurs_roles ur
    where ur.utilisateur_id = (select auth.uid()) and ur.organisation_id = organisations.id
      and ur.role = 'proprietaire_organisation'))
  with check (exists (select 1 from public.utilisateurs_roles ur
    where ur.utilisateur_id = (select auth.uid()) and ur.organisation_id = organisations.id
      and ur.role = 'proprietaire_organisation'));

revoke all on public.organisations from anon, authenticated;
grant select on public.organisations to authenticated;
grant update (nom, logo_chemin) on public.organisations to authenticated;

-- restaurants
create policy restaurants_lecture on public.restaurants for select to authenticated
  using (id in (select prive.restaurants_accessibles()) or (select prive.est_super_admin()));
create policy restaurants_modification on public.restaurants for update to authenticated
  using ((select prive.a_permission(id, 'parametres.modifier')))
  with check ((select prive.a_permission(id, 'parametres.modifier')));

revoke all on public.restaurants from anon, authenticated;
grant select on public.restaurants to authenticated;
-- Le statut, le slug et l'organisation ne sont jamais modifiables depuis l'espace restaurant.
grant update (
  nom, raison_sociale, numero_entreprise, numero_tva, adresse, code_postal, ville, pays,
  latitude, longitude, telephone, email_contact, devise, fuseau_horaire, heure_debut_journee,
  logo_chemin, couverture_chemin, couleur_principale
) on public.restaurants to authenticated;

-- parametres_restaurants
create policy parametres_lecture on public.parametres_restaurants for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
create policy parametres_modification on public.parametres_restaurants for update to authenticated
  using ((select prive.a_permission(restaurant_id, 'parametres.modifier')))
  with check ((select prive.a_permission(restaurant_id, 'parametres.modifier')));

revoke all on public.parametres_restaurants from anon, authenticated;
grant select on public.parametres_restaurants to authenticated;
grant update (
  politique_preparation, mode_sortie_commandes, temps_preparation_defaut_minutes,
  afficher_temps_estime_client, commandes_programmees_actives, delai_max_programmation_jours,
  chevalets_actifs, tables_actives
) on public.parametres_restaurants to authenticated;

-- permissions et rôles : catalogue lisible par les utilisateurs connectés.
create policy permissions_lecture on public.permissions for select to authenticated using (true);
create policy roles_lecture on public.roles for select to authenticated
  using (restaurant_id is null or restaurant_id in (select prive.restaurants_accessibles()));
create policy roles_permissions_lecture on public.roles_permissions for select to authenticated
  using (exists (select 1 from public.roles r where r.id = role_id
    and (r.restaurant_id is null or r.restaurant_id in (select prive.restaurants_accessibles()))));

revoke all on public.permissions, public.roles, public.roles_permissions from anon, authenticated;
grant select on public.permissions, public.roles, public.roles_permissions to authenticated;

-- employes : chacun voit sa propre fiche ; les gestionnaires voient l'équipe. Écriture au bloc B5.
create policy employes_lecture on public.employes for select to authenticated
  using (
    restaurant_id in (select prive.restaurants_accessibles())
    and (utilisateur_id = (select auth.uid()) or (select prive.a_permission(restaurant_id, 'employes.gerer')))
  );
create policy permissions_employes_lecture on public.permissions_employes for select to authenticated
  using (exists (select 1 from public.employes e where e.id = employe_id
    and e.restaurant_id in (select prive.restaurants_accessibles())
    and (e.utilisateur_id = (select auth.uid()) or (select prive.a_permission(e.restaurant_id, 'employes.gerer')))));

revoke all on public.employes, public.permissions_employes from anon, authenticated;
grant select (id, restaurant_id, utilisateur_id, role_id, actif, cree_le, maj_le) on public.employes to authenticated;
grant select on public.permissions_employes to authenticated;

-- -----------------------------------------------------------------------------
-- Création d'un restaurant par un utilisateur connecté
-- -----------------------------------------------------------------------------
create or replace function prive.slug_disponible(base text)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  candidat text;
  suffixe integer := 1;
begin
  candidat := base;
  while exists (select 1 from public.restaurants where slug = candidat) loop
    suffixe := suffixe + 1;
    candidat := left(base, 74) || '-' || suffixe;
  end loop;
  return candidat;
end;
$$;

create or replace function public.creer_restaurant(
  nom_restaurant text,
  ville_restaurant text,
  pays_restaurant text,
  devise_restaurant text,
  fuseau_restaurant text
)
returns table (id_restaurant uuid, slug_restaurant text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  utilisateur uuid := (select auth.uid());
  nouvelle_organisation uuid;
  nouveau_restaurant uuid;
  base_slug text;
  slug_final text;
  role_proprietaire uuid;
begin
  if utilisateur is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  if (select type from public.utilisateurs where id = utilisateur) <> 'personnel' then
    raise exception 'Seul un compte professionnel peut créer un restaurant' using errcode = '42501';
  end if;
  -- Limite de sécurité contre les créations en masse (une organisation peut en avoir plus via le Super Admin).
  if (select count(*) from public.restaurants where cree_par = utilisateur) >= 10 then
    raise exception 'Nombre maximal de restaurants atteint' using errcode = 'P0001';
  end if;

  nom_restaurant := btrim(nom_restaurant);
  if char_length(nom_restaurant) not between 1 and 120 then
    raise exception 'Nom de restaurant invalide' using errcode = '22023';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = fuseau_restaurant) then
    raise exception 'Fuseau horaire inconnu' using errcode = '22023';
  end if;

  base_slug := btrim(regexp_replace(lower(extensions.unaccent(nom_restaurant)), '[^a-z0-9]+', '-', 'g'), '-');
  if base_slug = '' then base_slug := 'restaurant'; end if;
  slug_final := prive.slug_disponible(left(base_slug, 70));

  insert into public.organisations (nom) values (nom_restaurant) returning id into nouvelle_organisation;

  insert into public.restaurants (organisation_id, nom, slug, ville, pays, devise, fuseau_horaire, cree_par)
  values (nouvelle_organisation, nom_restaurant, slug_final, nullif(btrim(ville_restaurant), ''),
          upper(pays_restaurant), upper(devise_restaurant), fuseau_restaurant, utilisateur)
  returning id into nouveau_restaurant;

  insert into public.parametres_restaurants (restaurant_id) values (nouveau_restaurant);

  insert into public.utilisateurs_roles (utilisateur_id, role, organisation_id)
  values (utilisateur, 'proprietaire_organisation', nouvelle_organisation);

  select id into role_proprietaire from public.roles where code = 'proprietaire' and restaurant_id is null;
  insert into public.employes (restaurant_id, utilisateur_id, role_id)
  values (nouveau_restaurant, utilisateur, role_proprietaire);

  insert into public.journaux_activite (restaurant_id, organisation_id, acteur_id, acteur_type, action, cible_table, cible_id)
  values (nouveau_restaurant, nouvelle_organisation, utilisateur, 'utilisateur', 'restaurant.cree', 'restaurants', nouveau_restaurant);

  return query select nouveau_restaurant, slug_final;
end;
$$;

revoke execute on function public.creer_restaurant(text, text, text, text, text) from public, anon;
grant execute on function public.creer_restaurant(text, text, text, text, text) to authenticated;

-- Liste des restaurants de l'utilisateur, y compris suspendus (pour afficher le message de suspension).
create or replace function public.mes_restaurants()
returns table (id uuid, nom text, slug text, statut public.statut_restaurant, motif_suspension text, role_code text, role_nom text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.nom, r.slug, r.statut,
         case when r.statut = 'suspendu' then r.motif_suspension end,
         coalesce(ro.code, 'proprietaire'), coalesce(ro.nom, 'Propriétaire')
  from public.restaurants r
  left join public.employes e on e.restaurant_id = r.id and e.utilisateur_id = (select auth.uid()) and e.actif
  left join public.roles ro on ro.id = e.role_id
  where r.statut <> 'resilie'
    and (
      e.id is not null
      or exists (select 1 from public.utilisateurs_roles ur
        where ur.utilisateur_id = (select auth.uid()) and ur.organisation_id = r.organisation_id
          and ur.role in ('proprietaire_organisation', 'gestionnaire_organisation'))
    )
  order by r.nom;
$$;

revoke execute on function public.mes_restaurants() from public, anon;
grant execute on function public.mes_restaurants() to authenticated;

-- Permissions de l'utilisateur dans un restaurant (pour afficher ou masquer les menus).
create or replace function public.mes_permissions(restaurant uuid)
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select p.code from public.permissions p where prive.a_permission(restaurant, p.code);
$$;

revoke execute on function public.mes_permissions(uuid) from public, anon;
grant execute on function public.mes_permissions(uuid) to authenticated;

grant select, insert, update on public.organisations, public.restaurants, public.parametres_restaurants,
  public.employes, public.permissions_employes to service_role;
grant select on public.permissions, public.roles, public.roles_permissions to service_role;

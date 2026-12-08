-- =============================================================================
-- Bloc B4 : formules, fonctionnalités, abonnements, paiements et suspensions
-- Décision D13 : prix affichés en franc CFA, paiement manuel (Orange Money, Wave, virement)
-- enregistré par le Super Admin, carte bancaire par Stripe en euros en option.
-- =============================================================================

create type public.statut_abonnement as enum ('essai', 'actif', 'en_retard', 'annule');
create type public.mode_facturation as enum ('manuel', 'stripe');
create type public.moyen_reglement_abonnement as enum (
  'orange_money', 'wave', 'virement', 'especes', 'carte_stripe', 'autre'
);

-- -----------------------------------------------------------------------------
-- Formules et prix (un prix par devise ; l'administrateur peut les modifier)
-- -----------------------------------------------------------------------------
create table public.plans_tarifaires (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z_]+$'),
  nom text not null check (char_length(nom) between 1 and 60),
  actif boolean not null default true,
  position integer not null default 0
);

create table public.prix_plans (
  plan_id uuid not null references public.plans_tarifaires (id) on delete cascade,
  devise text not null check (devise in ('XOF', 'XAF', 'EUR', 'MAD')),
  -- Montant mensuel en unités minimales (francs CFA ; centimes pour l'euro et le dirham).
  montant_mensuel integer not null check (montant_mensuel >= 0),
  -- Prix Stripe correspondant (euro uniquement, décision D13). Jamais de clé secrète ici.
  stripe_price_id text check (stripe_price_id ~ '^price_[A-Za-z0-9]+$'),
  primary key (plan_id, devise)
);

insert into public.plans_tarifaires (code, nom, position) values
  ('essentielle', 'Essentielle', 1),
  ('premium', 'Premium', 2);

-- Prix de référence du CDC (49,90 € et 99,90 €) et leur équivalent à la parité fixe 1 € = 655,957 FCFA.
insert into public.prix_plans (plan_id, devise, montant_mensuel)
select p.id, d.devise, case p.code when 'essentielle' then d.essentielle else d.premium end
from public.plans_tarifaires p
cross join (values ('EUR', 4990, 9990), ('XOF', 32732, 65530), ('XAF', 32732, 65530))
  as d(devise, essentielle, premium);

-- -----------------------------------------------------------------------------
-- Fonctionnalités soumises à la formule (le reste est inclus dans toutes les formules)
-- -----------------------------------------------------------------------------
create table public.fonctionnalites (
  code text primary key check (code ~ '^[a-z_]+$'),
  libelle text not null,
  module text not null,
  -- Vrai quand la fonctionnalité se compte (écrans, imprimantes) : la limite s'applique.
  avec_limite boolean not null default false
);

create table public.plans_fonctionnalites (
  plan_id uuid not null references public.plans_tarifaires (id) on delete cascade,
  fonctionnalite_code text not null references public.fonctionnalites (code) on delete cascade,
  -- null = illimité
  limite integer check (limite >= 0),
  primary key (plan_id, fonctionnalite_code)
);

-- Dérogations du Super Admin pour un restaurant : activer, désactiver ou changer une limite.
create table public.fonctionnalites_restaurants (
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  fonctionnalite_code text not null references public.fonctionnalites (code) on delete cascade,
  active boolean not null,
  limite integer check (limite >= 0),
  jusqu_au timestamptz,
  maj_le timestamptz not null default now(),
  primary key (restaurant_id, fonctionnalite_code)
);

create trigger fonctionnalites_restaurants_maj_le before update on public.fonctionnalites_restaurants
  for each row execute function prive.definir_maj_le();

insert into public.fonctionnalites (code, libelle, module, avec_limite) values
  ('ecrans', 'Écrans', 'materiel', true),
  ('imprimantes', 'Imprimantes', 'materiel', true),
  ('compositions_avancees', 'Étapes de composition et suppléments avancés', 'catalogue', false),
  ('variantes_ingredients', 'Variantes, sous-produits et ingrédients', 'catalogue', false),
  ('duplication_avancee', 'Duplication avancée', 'catalogue', false),
  ('regroupement_commandes', 'Regroupement de commandes et paiement groupé', 'caisse', false),
  ('ruptures_avancees', 'Ruptures avancées', 'catalogue', false),
  ('postes_preparation', 'Postes de préparation et écrans par poste', 'cuisine', false),
  ('ecran_comptoir_public', 'Écran comptoir et écran public', 'cuisine', false),
  ('tables_chevalets', 'Tables, chevalets et QR codes', 'service', false),
  ('temps_avances', 'Temps de préparation avancés, mode rush, commandes programmées avancées', 'cuisine', false),
  ('permissions_personnalisees', 'Permissions personnalisées', 'employes', false),
  ('statistiques_avancees', 'Statistiques avancées et export CSV', 'statistiques', false),
  ('multi_etablissements', 'Plusieurs établissements et cartes centralisées', 'organisation', false),
  ('historique_avance', 'Historique avancé des opérations', 'statistiques', false),
  ('livraison', 'Livraison', 'marketplace', false);

-- Essentielle : 1 écran et 1 imprimante. Premium : tout, sans limite (D10 : livraison en Premium).
insert into public.plans_fonctionnalites (plan_id, fonctionnalite_code, limite)
select p.id, f.code, case when p.code = 'essentielle' then 1 end
from public.plans_tarifaires p
join public.fonctionnalites f on p.code = 'premium' or f.code in ('ecrans', 'imprimantes');

-- -----------------------------------------------------------------------------
-- Abonnements, paiements, historique des suspensions
-- -----------------------------------------------------------------------------
create table public.abonnements (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null unique references public.restaurants (id) on delete cascade,
  plan_id uuid not null references public.plans_tarifaires (id),
  mode_facturation public.mode_facturation not null default 'manuel',
  statut public.statut_abonnement not null default 'essai',
  -- Fin de la période payée (ou de l'essai). Au-delà : retard, puis suspension après le délai de grâce.
  periode_fin timestamptz not null,
  -- null : délai de grâce par défaut de la plateforme
  delai_grace_jours integer check (delai_grace_jours between 0 and 60),
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now()
);

create trigger abonnements_maj_le before update on public.abonnements
  for each row execute function prive.definir_maj_le();

create table public.paiements_abonnements (
  id uuid primary key default gen_random_uuid(),
  abonnement_id uuid not null references public.abonnements (id) on delete cascade,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  montant integer not null check (montant > 0),
  devise text not null check (devise in ('XOF', 'XAF', 'EUR', 'MAD')),
  moyen public.moyen_reglement_abonnement not null,
  reference text check (char_length(reference) <= 120),
  mois integer not null check (mois between 1 and 24),
  periode_debut timestamptz not null,
  periode_fin timestamptz not null,
  enregistre_par uuid references public.utilisateurs (id) on delete set null,
  stripe_invoice_id text unique,
  cree_le timestamptz not null default now()
);

create index paiements_abonnements_restaurant on public.paiements_abonnements (restaurant_id, cree_le desc);

create table public.historique_suspensions (
  id bigint generated always as identity primary key,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  ancien_statut public.statut_restaurant not null,
  nouveau_statut public.statut_restaurant not null,
  motif text,
  acteur_id uuid references public.utilisateurs (id) on delete set null,
  acteur_type public.type_acteur not null,
  cree_le timestamptz not null default now()
);

create index historique_suspensions_restaurant on public.historique_suspensions (restaurant_id, cree_le desc);

-- Paiements et historique : ajout seul, comme le journal.
create trigger paiements_abonnements_ajout_seul before update or delete on public.paiements_abonnements
  for each row execute function prive.refuser_modification();
create trigger historique_suspensions_ajout_seul before update or delete on public.historique_suspensions
  for each row execute function prive.refuser_modification();

create table public.evenements_stripe (
  id text primary key check (id ~ '^evt_[A-Za-z0-9]+$'),
  type text not null,
  recu_le timestamptz not null default now(),
  traite_le timestamptz,
  erreur text
);

-- -----------------------------------------------------------------------------
-- Sécurité (RLS)
-- -----------------------------------------------------------------------------
alter table public.plans_tarifaires enable row level security;
alter table public.prix_plans enable row level security;
alter table public.fonctionnalites enable row level security;
alter table public.plans_fonctionnalites enable row level security;
alter table public.fonctionnalites_restaurants enable row level security;
alter table public.abonnements enable row level security;
alter table public.paiements_abonnements enable row level security;
alter table public.historique_suspensions enable row level security;
alter table public.evenements_stripe enable row level security;

-- Catalogue des formules : lisible par tout le monde (page de tarifs publique).
create policy plans_lecture on public.plans_tarifaires for select to anon, authenticated using (actif);
create policy plans_lecture_admin on public.plans_tarifaires for select to authenticated
  using ((select prive.est_super_admin()));
create policy prix_plans_lecture on public.prix_plans for select to anon, authenticated using (true);
create policy prix_plans_modification on public.prix_plans for update to authenticated
  using ((select prive.est_super_admin())) with check ((select prive.est_super_admin()));
create policy fonctionnalites_lecture on public.fonctionnalites for select to anon, authenticated using (true);
create policy plans_fonctionnalites_lecture on public.plans_fonctionnalites for select to anon, authenticated using (true);

revoke all on public.plans_tarifaires, public.prix_plans, public.fonctionnalites,
  public.plans_fonctionnalites from anon, authenticated;
grant select on public.plans_tarifaires, public.prix_plans, public.fonctionnalites,
  public.plans_fonctionnalites to anon, authenticated;
grant update (montant_mensuel, stripe_price_id) on public.prix_plans to authenticated;

-- Données d'un restaurant : lisibles par qui peut gérer l'abonnement, et par le Super Admin.
create policy fonctionnalites_restaurants_lecture on public.fonctionnalites_restaurants for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()) or (select prive.est_super_admin()));
create policy abonnements_lecture on public.abonnements for select to authenticated
  using ((select prive.a_permission(restaurant_id, 'abonnement.gerer')) or (select prive.est_super_admin()));
create policy paiements_abonnements_lecture on public.paiements_abonnements for select to authenticated
  using ((select prive.a_permission(restaurant_id, 'abonnement.gerer')) or (select prive.est_super_admin()));
create policy historique_suspensions_lecture on public.historique_suspensions for select to authenticated
  using ((select prive.est_super_admin()));

revoke all on public.fonctionnalites_restaurants, public.abonnements, public.paiements_abonnements,
  public.historique_suspensions, public.evenements_stripe from anon, authenticated;
grant select on public.fonctionnalites_restaurants, public.abonnements, public.paiements_abonnements,
  public.historique_suspensions to authenticated;
-- Les écritures passent par les fonctions ci-dessous ou par le serveur (webhook Stripe).
grant select, insert, update on public.abonnements, public.fonctionnalites_restaurants to service_role;
grant select, insert on public.paiements_abonnements, public.historique_suspensions to service_role;
grant select, insert, update on public.evenements_stripe to service_role;
grant select on public.plans_tarifaires, public.prix_plans, public.fonctionnalites,
  public.plans_fonctionnalites to service_role;
grant select, update on public.restaurants to service_role;

-- -----------------------------------------------------------------------------
-- Fonctionnalités actives
-- -----------------------------------------------------------------------------
-- Vrai si la fonctionnalité est active pour ce restaurant : dérogation en cours, sinon la formule.
create or replace function prive.fonctionnalite_active(restaurant uuid, fonctionnalite text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select fr.active from public.fonctionnalites_restaurants fr
      where fr.restaurant_id = restaurant and fr.fonctionnalite_code = fonctionnalite
        and (fr.jusqu_au is null or fr.jusqu_au > now())),
    exists (select 1 from public.abonnements a
      join public.plans_fonctionnalites pf on pf.plan_id = a.plan_id
      where a.restaurant_id = restaurant and pf.fonctionnalite_code = fonctionnalite)
  );
$$;

-- Limite applicable (null = illimité). Sans la fonctionnalité, la limite est 0.
create or replace function prive.limite_fonctionnalite(restaurant uuid, fonctionnalite text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not prive.fonctionnalite_active(restaurant, fonctionnalite) then 0
    else coalesce(
      (select fr.limite from public.fonctionnalites_restaurants fr
        where fr.restaurant_id = restaurant and fr.fonctionnalite_code = fonctionnalite
          and fr.active and (fr.jusqu_au is null or fr.jusqu_au > now()) and fr.limite is not null),
      (select pf.limite from public.abonnements a
        join public.plans_fonctionnalites pf on pf.plan_id = a.plan_id
        where a.restaurant_id = restaurant and pf.fonctionnalite_code = fonctionnalite)
    )
  end;
$$;

revoke execute on function prive.fonctionnalite_active(uuid, text) from public;
revoke execute on function prive.limite_fonctionnalite(uuid, text) from public;
grant execute on function prive.fonctionnalite_active(uuid, text) to authenticated, service_role;
grant execute on function prive.limite_fonctionnalite(uuid, text) to authenticated, service_role;

-- Fonctionnalités du restaurant, pour afficher ou verrouiller les menus (cadenas Premium).
create or replace function public.mes_fonctionnalites(restaurant uuid)
returns table (code text, active boolean, limite integer)
language sql
stable
security definer
set search_path = ''
as $$
  select f.code, prive.fonctionnalite_active(restaurant, f.code), prive.limite_fonctionnalite(restaurant, f.code)
  from public.fonctionnalites f
  where restaurant in (select prive.restaurants_accessibles()) or prive.est_super_admin();
$$;

revoke execute on function public.mes_fonctionnalites(uuid) from public, anon;
grant execute on function public.mes_fonctionnalites(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Essai gratuit à la création (décision D4 : 14 jours en Premium, sans carte)
-- -----------------------------------------------------------------------------
create or replace function prive.creer_abonnement_essai()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.abonnements (restaurant_id, plan_id, statut, periode_fin)
  select new.id, p.id, 'essai', now() + interval '14 days'
  from public.plans_tarifaires p where p.code = 'premium';
  return new;
end;
$$;

create trigger restaurants_abonnement_essai after insert on public.restaurants
  for each row execute function prive.creer_abonnement_essai();

-- -----------------------------------------------------------------------------
-- Changement de statut d'un restaurant (toujours tracé)
-- -----------------------------------------------------------------------------
-- Ferme les sessions des personnes qui n'ont plus aucun restaurant accessible (R3.1, R3.6).
create or replace function prive.fermer_sessions_restaurant(restaurant uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  personnes uuid[];
begin
  select coalesce(array_agg(e.utilisateur_id), '{}') into personnes
  from public.employes e
  where e.restaurant_id = restaurant and e.actif
    and not exists (select 1 from public.utilisateurs_roles ur
      where ur.utilisateur_id = e.utilisateur_id and ur.role in ('super_admin', 'support_plateforme'))
    and not exists (select 1 from public.employes autre
      join public.restaurants r on r.id = autre.restaurant_id
      where autre.utilisateur_id = e.utilisateur_id and autre.actif and autre.restaurant_id <> restaurant
        and r.statut in ('actif', 'paiement_en_retard'));
  -- auth.sessions n'existe que dans Supabase (absente de l'environnement de test sans Docker).
  if cardinality(personnes) > 0 and to_regclass('auth.sessions') is not null then
    execute 'delete from auth.sessions where user_id = any($1)' using personnes;
  end if;
end;
$$;

create or replace function prive.changer_statut_restaurant(
  restaurant uuid,
  nouveau public.statut_restaurant,
  motif_changement text,
  acteur uuid,
  type_acteur public.type_acteur
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  ancien public.statut_restaurant;
  organisation uuid;
begin
  select r.statut, r.organisation_id into ancien, organisation
  from public.restaurants r where r.id = restaurant for update;
  if ancien is null then
    raise exception 'Restaurant introuvable' using errcode = 'P0002';
  end if;
  if ancien = nouveau then return; end if;

  update public.restaurants
  set statut = nouveau,
      motif_suspension = case when nouveau = 'suspendu' then motif_changement end
  where id = restaurant;

  insert into public.historique_suspensions (restaurant_id, ancien_statut, nouveau_statut, motif, acteur_id, acteur_type)
  values (restaurant, ancien, nouveau, motif_changement, acteur, type_acteur);

  insert into public.journaux_activite (restaurant_id, organisation_id, acteur_id, acteur_type, action, cible_table, cible_id, details)
  values (restaurant, organisation, acteur, type_acteur, 'restaurant.statut_modifie', 'restaurants', restaurant,
          jsonb_build_object('ancien', ancien, 'nouveau', nouveau, 'motif', motif_changement));

  if nouveau in ('suspendu', 'resilie') then
    perform prive.fermer_sessions_restaurant(restaurant);
  end if;
end;
$$;

revoke execute on function prive.fermer_sessions_restaurant(uuid) from public;
revoke execute on function prive.changer_statut_restaurant(uuid, public.statut_restaurant, text, uuid, public.type_acteur) from public;
grant execute on function prive.changer_statut_restaurant(uuid, public.statut_restaurant, text, uuid, public.type_acteur) to service_role;

-- -----------------------------------------------------------------------------
-- Échéances : retard puis suspension automatique après le délai de grâce
-- -----------------------------------------------------------------------------
create or replace function prive.appliquer_echeances()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  ligne record;
  grace_defaut integer := coalesce(
    (select (valeur #>> '{}')::integer from public.parametres_plateforme where cle = 'delai_grace_jours'), 7);
  modifies integer := 0;
begin
  for ligne in
    select a.id, a.restaurant_id, a.periode_fin, coalesce(a.delai_grace_jours, grace_defaut) as grace, r.statut
    from public.abonnements a
    join public.restaurants r on r.id = a.restaurant_id
    where a.statut <> 'annule' and a.periode_fin < now() and r.statut in ('actif', 'paiement_en_retard')
  loop
    if ligne.periode_fin + make_interval(days => ligne.grace) < now() then
      perform prive.changer_statut_restaurant(ligne.restaurant_id, 'suspendu',
        'Abonnement impayé', null, 'systeme');
      update public.abonnements set statut = 'en_retard' where id = ligne.id;
      modifies := modifies + 1;
    elsif ligne.statut = 'actif' then
      perform prive.changer_statut_restaurant(ligne.restaurant_id, 'paiement_en_retard',
        'Échéance dépassée', null, 'systeme');
      update public.abonnements set statut = 'en_retard' where id = ligne.id;
      modifies := modifies + 1;
    end if;
  end loop;
  return modifies;
end;
$$;

revoke execute on function prive.appliquer_echeances() from public;
grant execute on function prive.appliquer_echeances() to service_role;

-- Vérification toutes les heures, quand pg_cron est disponible (Supabase).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('restoeat-echeances-abonnements', '7 * * * *', 'select prive.appliquer_echeances()');
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Actions du Super Admin
-- -----------------------------------------------------------------------------
-- Enregistre un règlement reçu (Mobile Money, virement…) et prolonge l'abonnement.
-- R2.6 : seule cette confirmation (ou Stripe) réactive un restaurant suspendu.
create or replace function public.admin_enregistrer_paiement(
  restaurant uuid,
  montant_paye integer,
  devise_paiement text,
  moyen_paiement public.moyen_reglement_abonnement,
  reference_paiement text,
  nombre_mois integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  administrateur uuid := (select auth.uid());
  abonnement public.abonnements%rowtype;
  debut timestamptz;
  fin timestamptz;
  paiement uuid;
  statut_actuel public.statut_restaurant;
begin
  if not prive.est_super_admin() then
    raise exception 'Réservé au Super Admin avec double authentification' using errcode = '42501';
  end if;
  if moyen_paiement = 'carte_stripe' then
    raise exception 'Les paiements par carte sont enregistrés par Stripe' using errcode = '22023';
  end if;
  select * into abonnement from public.abonnements where restaurant_id = restaurant for update;
  if abonnement.id is null then
    raise exception 'Abonnement introuvable' using errcode = 'P0002';
  end if;
  select statut into statut_actuel from public.restaurants where id = restaurant;
  if statut_actuel = 'resilie' then
    raise exception 'Restaurant résilié' using errcode = '22023';
  end if;

  -- La nouvelle période suit la précédente si elle n'est pas finie, sinon commence aujourd'hui.
  debut := greatest(abonnement.periode_fin, now());
  fin := debut + make_interval(months => nombre_mois);

  insert into public.paiements_abonnements
    (abonnement_id, restaurant_id, montant, devise, moyen, reference, mois, periode_debut, periode_fin, enregistre_par)
  values (abonnement.id, restaurant, montant_paye, devise_paiement, moyen_paiement,
          nullif(btrim(reference_paiement), ''), nombre_mois, debut, fin, administrateur)
  returning id into paiement;

  update public.abonnements set statut = 'actif', periode_fin = fin, mode_facturation = 'manuel'
  where id = abonnement.id;

  insert into public.journaux_activite (restaurant_id, acteur_id, acteur_type, action, cible_table, cible_id, details)
  values (restaurant, administrateur, 'super_admin', 'abonnement.paiement_enregistre', 'paiements_abonnements', paiement,
          jsonb_build_object('montant', montant_paye, 'devise', devise_paiement, 'moyen', moyen_paiement, 'mois', nombre_mois));

  if statut_actuel in ('suspendu', 'paiement_en_retard') then
    perform prive.changer_statut_restaurant(restaurant, 'actif', 'Paiement reçu', administrateur, 'super_admin');
  end if;
  return paiement;
end;
$$;

-- Suspend, réactive ou résilie un restaurant (motif obligatoire pour suspendre ou résilier).
create or replace function public.admin_changer_statut_restaurant(
  restaurant uuid,
  nouveau public.statut_restaurant,
  motif_changement text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not prive.est_super_admin() then
    raise exception 'Réservé au Super Admin avec double authentification' using errcode = '42501';
  end if;
  if nouveau in ('suspendu', 'resilie') and char_length(btrim(coalesce(motif_changement, ''))) < 3 then
    raise exception 'Motif obligatoire' using errcode = '22023';
  end if;
  perform prive.changer_statut_restaurant(restaurant, nouveau, nullif(btrim(motif_changement), ''),
    (select auth.uid()), 'super_admin');
end;
$$;

-- Change la formule d'un restaurant. Rien n'est supprimé (R2.3) : ce qui dépasse est désactivé par les blocs concernés.
create or replace function public.admin_changer_formule(restaurant uuid, code_formule text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  formule uuid;
begin
  if not prive.est_super_admin() then
    raise exception 'Réservé au Super Admin avec double authentification' using errcode = '42501';
  end if;
  select id into formule from public.plans_tarifaires where code = code_formule and actif;
  if formule is null then
    raise exception 'Formule inconnue' using errcode = '22023';
  end if;
  update public.abonnements set plan_id = formule where restaurant_id = restaurant;
  if not found then
    raise exception 'Abonnement introuvable' using errcode = 'P0002';
  end if;
  insert into public.journaux_activite (restaurant_id, acteur_id, acteur_type, action, cible_table, details)
  values (restaurant, (select auth.uid()), 'super_admin', 'abonnement.formule_modifiee', 'abonnements',
          jsonb_build_object('formule', code_formule));
end;
$$;

-- Dérogation : active ou désactive une fonctionnalité pour un restaurant ; null rend la main à la formule.
create or replace function public.admin_definir_fonctionnalite(
  restaurant uuid,
  fonctionnalite text,
  activer boolean,
  limite_specifique integer default null,
  jusqu_a timestamptz default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not prive.est_super_admin() then
    raise exception 'Réservé au Super Admin avec double authentification' using errcode = '42501';
  end if;
  if activer is null then
    delete from public.fonctionnalites_restaurants
    where restaurant_id = restaurant and fonctionnalite_code = fonctionnalite;
  else
    insert into public.fonctionnalites_restaurants (restaurant_id, fonctionnalite_code, active, limite, jusqu_au)
    values (restaurant, fonctionnalite, activer, limite_specifique, jusqu_a)
    on conflict (restaurant_id, fonctionnalite_code)
    do update set active = excluded.active, limite = excluded.limite, jusqu_au = excluded.jusqu_au;
  end if;
  insert into public.journaux_activite (restaurant_id, acteur_id, acteur_type, action, cible_table, details)
  values (restaurant, (select auth.uid()), 'super_admin', 'abonnement.fonctionnalite_modifiee', 'fonctionnalites_restaurants',
          jsonb_build_object('fonctionnalite', fonctionnalite, 'active', activer, 'limite', limite_specifique));
end;
$$;

revoke execute on function public.admin_enregistrer_paiement(uuid, integer, text, public.moyen_reglement_abonnement, text, integer) from public, anon;
grant execute on function public.admin_enregistrer_paiement(uuid, integer, text, public.moyen_reglement_abonnement, text, integer) to authenticated;
revoke execute on function public.admin_changer_statut_restaurant(uuid, public.statut_restaurant, text) from public, anon;
grant execute on function public.admin_changer_statut_restaurant(uuid, public.statut_restaurant, text) to authenticated;
revoke execute on function public.admin_changer_formule(uuid, text) from public, anon;
grant execute on function public.admin_changer_formule(uuid, text) to authenticated;
revoke execute on function public.admin_definir_fonctionnalite(uuid, text, boolean, integer, timestamptz) from public, anon;
grant execute on function public.admin_definir_fonctionnalite(uuid, text, boolean, integer, timestamptz) to authenticated;

-- -----------------------------------------------------------------------------
-- Paiement Stripe confirmé (appelé uniquement par le webhook, avec la clé secrète)
-- -----------------------------------------------------------------------------
create or replace function public.stripe_paiement_confirme(
  restaurant uuid,
  facture text,
  montant_paye integer,
  devise_paiement text,
  fin_periode timestamptz,
  client_stripe text,
  abonnement_stripe text,
  code_formule text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  abonnement public.abonnements%rowtype;
  statut_actuel public.statut_restaurant;
begin
  select * into abonnement from public.abonnements where restaurant_id = restaurant for update;
  if abonnement.id is null then
    raise exception 'Abonnement introuvable' using errcode = 'P0002';
  end if;
  -- Une facture n'est comptée qu'une fois.
  if exists (select 1 from public.paiements_abonnements where stripe_invoice_id = facture) then
    return;
  end if;
  insert into public.paiements_abonnements
    (abonnement_id, restaurant_id, montant, devise, moyen, mois, periode_debut, periode_fin, stripe_invoice_id)
  values (abonnement.id, restaurant, montant_paye, upper(devise_paiement), 'carte_stripe', 1,
          least(now(), fin_periode), greatest(fin_periode, abonnement.periode_fin), facture);
  update public.abonnements
  set statut = 'actif', mode_facturation = 'stripe', periode_fin = greatest(fin_periode, periode_fin),
      stripe_customer_id = coalesce(client_stripe, stripe_customer_id),
      stripe_subscription_id = coalesce(abonnement_stripe, stripe_subscription_id),
      plan_id = coalesce((select p.id from public.plans_tarifaires p where p.code = code_formule), plan_id)
  where id = abonnement.id;
  select statut into statut_actuel from public.restaurants where id = restaurant;
  if statut_actuel in ('suspendu', 'paiement_en_retard') then
    perform prive.changer_statut_restaurant(restaurant, 'actif', 'Paiement Stripe reçu', null, 'systeme');
  end if;
end;
$$;

revoke execute on function public.stripe_paiement_confirme(uuid, text, integer, text, timestamptz, text, text, text) from public, anon, authenticated;
grant execute on function public.stripe_paiement_confirme(uuid, text, integer, text, timestamptz, text, text, text) to service_role;

-- -----------------------------------------------------------------------------
-- Coordonnées de paiement manuel affichées aux restaurants (numéros Orange Money, Wave, virement)
-- -----------------------------------------------------------------------------
insert into public.parametres_plateforme (cle, valeur) values
  ('paiement_manuel', '{"orange_money": null, "wave": null, "virement": null}');

drop policy parametres_plateforme_lecture on public.parametres_plateforme;
create policy parametres_plateforme_lecture on public.parametres_plateforme for select to authenticated
  using (cle in ('contact_support', 'paiement_manuel') or (select prive.est_super_admin()));

-- Statistiques : chiffre d'affaires des abonnements sur 30 jours, par devise.
create or replace function public.admin_revenus_abonnements()
returns table (devise text, montant bigint, paiements bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not prive.est_super_admin() then
    raise exception 'Réservé au Super Admin avec double authentification' using errcode = '42501';
  end if;
  return query
  select p.devise, sum(p.montant)::bigint, count(*)
  from public.paiements_abonnements p
  where p.cree_le > now() - interval '30 days'
  group by p.devise
  order by p.devise;
end;
$$;

revoke execute on function public.admin_revenus_abonnements() from public, anon;
grant execute on function public.admin_revenus_abonnements() to authenticated;

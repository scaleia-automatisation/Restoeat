-- =============================================================================
-- Bloc B22 : organisations multi-établissements (Premium).
-- Regroupement des restaurants d'un même propriétaire, catalogue central déployé
-- sur plusieurs restaurants, prix communs ou spécifiques, surcharges locales
-- autorisées ou non, comparaison des restaurants. Règles R18 (docs/BUSINESS_RULES.md).
-- Chaque restaurant garde ses commandes, encaissements, clients, employés,
-- horaires, ruptures, matériel et statistiques (R18.3) : rien de cela ne bouge.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Produits communs de l'organisation et leur lien avec les produits des restaurants
-- -----------------------------------------------------------------------------
create table public.produits_organisation (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  nom text not null check (char_length(btrim(nom)) between 1 and 120),
  description text check (char_length(description) <= 1000),
  prix integer not null check (prix between 0 and 1000000000),
  categorie text check (char_length(btrim(categorie)) between 1 and 80),
  actif boolean not null default true,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now()
);
create unique index produits_organisation_nom on public.produits_organisation (organisation_id, lower(btrim(nom)));
create trigger produits_organisation_maj_le before update on public.produits_organisation
  for each row execute function prive.definir_maj_le();

alter table public.produits
  add column produit_organisation_id uuid references public.produits_organisation (id) on delete set null,
  -- Prix propre à ce restaurant (R18.2) ; sinon le prix commun s'applique.
  add column prix_specifique boolean not null default false;
create unique index produits_deploiement on public.produits (restaurant_id, produit_organisation_id)
  where produit_organisation_id is not null;

alter table public.produits_organisation enable row level security;
create policy produits_organisation_lecture on public.produits_organisation for select to authenticated
  using (organisation_id in (select r.organisation_id from public.restaurants r
                             where r.id in (select prive.restaurants_accessibles())));
revoke all on public.produits_organisation from anon, authenticated;
grant select on public.produits_organisation to authenticated;
grant select, insert, update, delete on public.produits_organisation to service_role;

-- -----------------------------------------------------------------------------
-- Droits : responsable (propriétaire ou gestionnaire) de l'organisation, en Premium.
-- -----------------------------------------------------------------------------
create or replace function prive.responsable_organisation(organisation uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.utilisateurs_roles ur
                 where ur.utilisateur_id = (select auth.uid()) and ur.organisation_id = organisation
                   and ur.role in ('proprietaire_organisation', 'gestionnaire_organisation'));
$$;
revoke execute on function prive.responsable_organisation(uuid) from public;
grant execute on function prive.responsable_organisation(uuid) to authenticated;

-- Premium : au moins un restaurant actif de l'organisation a « multi_etablissements ».
create or replace function prive.organisation_premium(organisation uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.restaurants r
                 where r.organisation_id = organisation and r.statut in ('actif', 'paiement_en_retard')
                   and prive.fonctionnalite_active(r.id, 'multi_etablissements'));
$$;
revoke execute on function prive.organisation_premium(uuid) from public;

create or replace function prive.verifier_organisation(organisation uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if organisation is null or not prive.responsable_organisation(organisation) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if not prive.organisation_premium(organisation) then
    raise exception 'Les organisations multi-établissements sont réservées à la formule Premium'
      using errcode = '42501';
  end if;
end;
$$;
revoke execute on function prive.verifier_organisation(uuid) from public;

-- -----------------------------------------------------------------------------
-- Surcharges locales (R18.2) : sans autorisation, un restaurant ne modifie pas
-- le nom, la description ni le prix d'un produit commun. La propagation depuis
-- l'organisation passe par un réglage de transaction.
-- -----------------------------------------------------------------------------
create or replace function prive.proteger_produit_commun()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.produit_organisation_id is null
     or coalesce(current_setting('restoeat.propagation_organisation', true), '') = 'oui'
     or (select auth.uid()) is null then
    return new;
  end if;
  if (new.nom, coalesce(new.description, ''), new.prix, new.prix_specifique, new.produit_organisation_id)
     is distinct from (old.nom, coalesce(old.description, ''), old.prix, old.prix_specifique, old.produit_organisation_id)
     and not (select o.surcharges_locales_autorisees from public.organisations o
              join public.restaurants r on r.organisation_id = o.id where r.id = new.restaurant_id) then
    raise exception 'Produit commun de l''organisation : modification locale non autorisée' using errcode = '42501';
  end if;
  -- Un prix modifié sur place devient un prix spécifique.
  if new.prix <> old.prix then
    new.prix_specifique := true;
  end if;
  return new;
end;
$$;
create trigger produits_proteger_commun before update on public.produits
  for each row execute function prive.proteger_produit_commun();

-- -----------------------------------------------------------------------------
-- Vue d'ensemble de l'organisation d'un restaurant (pour la page Organisation)
-- -----------------------------------------------------------------------------
create or replace function public.mon_organisation(restaurant uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  o public.organisations;
begin
  select og.* into o from public.organisations og join public.restaurants r on r.organisation_id = og.id
  where r.id = restaurant;
  if o.id is null or not prive.responsable_organisation(o.id) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'id', o.id, 'nom', o.nom, 'premium', prive.organisation_premium(o.id),
    'surcharges_locales_autorisees', o.surcharges_locales_autorisees,
    'restaurants', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'nom', r.nom, 'slug', r.slug,
                     'devise', r.devise, 'statut', r.statut) order by r.nom)
                   from public.restaurants r where r.organisation_id = o.id and r.statut <> 'resilie'), '[]'::jsonb),
    -- Autres restaurants dont l'utilisateur est propriétaire, rattachables à ce groupe.
    'rattachables', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'nom', r.nom, 'slug', r.slug)
                       order by r.nom)
                     from public.restaurants r
                     where r.organisation_id <> o.id and r.statut <> 'resilie'
                       and exists (select 1 from public.utilisateurs_roles ur
                                   where ur.utilisateur_id = (select auth.uid())
                                     and ur.organisation_id = r.organisation_id
                                     and ur.role = 'proprietaire_organisation')), '[]'::jsonb),
    'produits', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nom', p.nom,
                   'description', p.description, 'prix', p.prix, 'categorie', p.categorie, 'actif', p.actif,
                   'deploiements', coalesce((select jsonb_agg(jsonb_build_object('restaurant_id', d.restaurant_id,
                                     'produit_id', d.id, 'prix', d.prix, 'prix_specifique', d.prix_specifique,
                                     'actif', d.actif and d.archive_le is null))
                                   from public.produits d where d.produit_organisation_id = p.id), '[]'::jsonb))
                   order by p.categorie nulls last, p.nom)
                 from public.produits_organisation p where p.organisation_id = o.id), '[]'::jsonb));
end;
$$;

-- Renommer l'organisation et autoriser (ou non) les surcharges locales.
create or replace function public.regler_organisation(organisation uuid, nom_organisation text,
  surcharges_autorisees boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform prive.verifier_organisation(organisation);
  if char_length(btrim(coalesce(nom_organisation, ''))) not between 1 and 120 then
    raise exception 'Nom d''organisation invalide' using errcode = '22023';
  end if;
  update public.organisations set nom = btrim(nom_organisation),
    surcharges_locales_autorisees = coalesce(surcharges_autorisees, true),
    catalogue_centralise = exists (select 1 from public.produits_organisation p where p.organisation_id = organisation)
  where id = organisation;
end;
$$;

-- Rattache un autre restaurant du même propriétaire à l'organisation (R18.1).
-- Son ancienne organisation, vide, est supprimée.
create or replace function public.rattacher_restaurant(organisation uuid, restaurant uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  ancienne uuid;
begin
  perform prive.verifier_organisation(organisation);
  select r.organisation_id into ancienne from public.restaurants r where r.id = restaurant for update;
  if ancienne is null then
    raise exception 'Restaurant introuvable' using errcode = 'P0002';
  end if;
  if ancienne = organisation then
    return;
  end if;
  if not exists (select 1 from public.utilisateurs_roles ur
                 where ur.utilisateur_id = (select auth.uid()) and ur.organisation_id = ancienne
                   and ur.role = 'proprietaire_organisation') then
    raise exception 'Seul le propriétaire du restaurant peut le rattacher' using errcode = '42501';
  end if;
  -- Les prix communs sont en une seule monnaie.
  if exists (select 1 from public.restaurants r, public.restaurants cible
             where r.organisation_id = organisation and cible.id = restaurant and r.devise <> cible.devise) then
    raise exception 'Les restaurants d''un groupe utilisent la même monnaie' using errcode = '22023';
  end if;
  update public.restaurants set organisation_id = organisation where id = restaurant;
  update public.produits set organisation_id = organisation where restaurant_id = restaurant and organisation_id is not null;
  insert into public.journaux_activite (restaurant_id, organisation_id, acteur_id, acteur_type, action, cible_table, cible_id,
    details)
  values (restaurant, organisation, (select auth.uid()), 'utilisateur', 'restaurant.rattache', 'restaurants', restaurant,
    jsonb_build_object('ancienne_organisation', ancienne));
  if not exists (select 1 from public.restaurants r where r.organisation_id = ancienne) then
    delete from public.produits_organisation where organisation_id = ancienne;
    delete from public.utilisateurs_roles where organisation_id = ancienne;
    delete from public.organisations where id = ancienne;
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Catalogue central (R18.1, R18.2)
-- -----------------------------------------------------------------------------
-- Crée ou modifie un produit commun et répercute nom, description et prix commun
-- sur les restaurants où il est déployé (sauf prix spécifiques).
create or replace function public.enregistrer_produit_organisation(organisation uuid, produit uuid,
  nom_produit text, description_produit text, prix_produit integer, categorie_produit text, actif_produit boolean)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  identifiant uuid := produit;
begin
  perform prive.verifier_organisation(organisation);
  if char_length(btrim(coalesce(nom_produit, ''))) not between 1 and 120 then
    raise exception 'Nom de produit invalide' using errcode = '22023';
  end if;
  if prix_produit is null or prix_produit not between 0 and 1000000000 then
    raise exception 'Prix invalide' using errcode = '22023';
  end if;
  begin
    if identifiant is null then
      insert into public.produits_organisation (organisation_id, nom, description, prix, categorie, actif)
      values (organisation, btrim(nom_produit), nullif(btrim(coalesce(description_produit, '')), ''), prix_produit,
              nullif(btrim(coalesce(categorie_produit, '')), ''), coalesce(actif_produit, true))
      returning id into identifiant;
    else
      update public.produits_organisation set nom = btrim(nom_produit),
        description = nullif(btrim(coalesce(description_produit, '')), ''), prix = prix_produit,
        categorie = nullif(btrim(coalesce(categorie_produit, '')), ''), actif = coalesce(actif_produit, true)
      where id = identifiant and organisation_id = organisation;
      if not found then
        raise exception 'Produit introuvable' using errcode = 'P0002';
      end if;
    end if;
  exception when unique_violation then
    raise exception 'Un produit commun porte déjà ce nom' using errcode = '22023';
  end;

  perform set_config('restoeat.propagation_organisation', 'oui', true);
  update public.produits d set nom = btrim(nom_produit),
    description = nullif(btrim(coalesce(description_produit, '')), ''),
    prix = case when d.prix_specifique then d.prix else prix_produit end,
    actif = coalesce(actif_produit, true) and d.archive_le is null
  where d.produit_organisation_id = identifiant;
  perform set_config('restoeat.propagation_organisation', '', true);
  update public.organisations set catalogue_centralise = true where id = organisation;
  return identifiant;
end;
$$;

-- Déploie un produit commun sur des restaurants de l'organisation ; les autres le retirent (archivé).
create or replace function public.deployer_produit_organisation(produit uuid, restaurants uuid[])
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  p public.produits_organisation;
  cible record;
  categorie_cible uuid;
  deployes integer := 0;
begin
  select * into p from public.produits_organisation x where x.id = produit;
  perform prive.verifier_organisation(p.organisation_id);
  perform set_config('restoeat.propagation_organisation', 'oui', true);
  for cible in
    select r.id from public.restaurants r
    where r.organisation_id = p.organisation_id and r.id = any (coalesce(restaurants, '{}'))
  loop
    categorie_cible := null;
    if p.categorie is not null then
      select c.id into categorie_cible from public.categories c
      where c.restaurant_id = cible.id and lower(btrim(c.nom)) = lower(p.categorie) limit 1;
      if categorie_cible is null then
        insert into public.categories (restaurant_id, nom, position)
        values (cible.id, p.categorie,
                coalesce((select max(c.position) + 1 from public.categories c where c.restaurant_id = cible.id), 0))
        returning id into categorie_cible;
      end if;
    end if;
    insert into public.produits (restaurant_id, organisation_id, categorie_id, nom, description, prix, actif,
      produit_organisation_id)
    values (cible.id, p.organisation_id, categorie_cible, p.nom, p.description, p.prix, p.actif, p.id)
    on conflict (restaurant_id, produit_organisation_id) where produit_organisation_id is not null
    do update set archive_le = null, actif = p.actif;
    deployes := deployes + 1;
  end loop;
  -- Retiré d'un restaurant : archivé (l'historique des commandes reste intact).
  update public.produits d set archive_le = now(), actif = false
  where d.produit_organisation_id = p.id and d.archive_le is null
    and not (d.restaurant_id = any (coalesce(restaurants, '{}')));
  perform set_config('restoeat.propagation_organisation', '', true);
  return deployes;
end;
$$;

-- Prix spécifique d'un restaurant pour un produit commun (null : retour au prix commun).
create or replace function public.definir_prix_restaurant(produit uuid, restaurant uuid, prix_restaurant integer)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  p public.produits_organisation;
begin
  select * into p from public.produits_organisation x where x.id = produit;
  perform prive.verifier_organisation(p.organisation_id);
  if prix_restaurant is not null and prix_restaurant not between 0 and 1000000000 then
    raise exception 'Prix invalide' using errcode = '22023';
  end if;
  perform set_config('restoeat.propagation_organisation', 'oui', true);
  update public.produits d set prix = coalesce(prix_restaurant, p.prix), prix_specifique = prix_restaurant is not null
  where d.produit_organisation_id = p.id and d.restaurant_id = restaurant;
  if not found then
    raise exception 'Ce produit n''est pas déployé dans ce restaurant' using errcode = '22023';
  end if;
  perform set_config('restoeat.propagation_organisation', '', true);
end;
$$;

-- -----------------------------------------------------------------------------
-- Comparaison des restaurants du groupe (R18.4), par journées de service.
-- -----------------------------------------------------------------------------
create or replace function public.comparaison_organisation(organisation uuid, debut date, fin date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform prive.verifier_organisation(organisation);
  if debut is null or fin is null or fin < debut or fin - debut > 400 then
    raise exception 'Période invalide' using errcode = '22023';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('restaurant', r.nom, 'slug', r.slug, 'devise', r.devise,
      'commandes', coalesce(t.n, 0), 'chiffre_affaires', coalesce(t.total, 0),
      'panier_moyen', coalesce(t.moyen, 0), 'annulees', coalesce(t.annulees, 0))
      order by coalesce(t.total, 0) desc, r.nom)
    from public.restaurants r
    left join lateral (
      select count(*) filter (where c.statut <> 'annulee') as n,
             sum(c.total) filter (where c.statut <> 'annulee') as total,
             round(avg(c.total) filter (where c.statut <> 'annulee')) as moyen,
             count(*) filter (where c.statut = 'annulee') as annulees
      from public.commandes c where c.restaurant_id = r.id and c.jour_service between debut and fin
    ) t on true
    where r.organisation_id = organisation and r.statut <> 'resilie'), '[]'::jsonb);
end;
$$;

revoke execute on function public.mon_organisation(uuid), public.regler_organisation(uuid, text, boolean),
  public.rattacher_restaurant(uuid, uuid),
  public.enregistrer_produit_organisation(uuid, uuid, text, text, integer, text, boolean),
  public.deployer_produit_organisation(uuid, uuid[]), public.definir_prix_restaurant(uuid, uuid, integer),
  public.comparaison_organisation(uuid, date, date) from public, anon;
grant execute on function public.mon_organisation(uuid), public.regler_organisation(uuid, text, boolean),
  public.rattacher_restaurant(uuid, uuid),
  public.enregistrer_produit_organisation(uuid, uuid, text, text, integer, text, boolean),
  public.deployer_produit_organisation(uuid, uuid[]), public.definir_prix_restaurant(uuid, uuid, integer),
  public.comparaison_organisation(uuid, date, date) to authenticated;

-- =============================================================================
-- Bloc B9 : moyens de paiement, modes de commande, numéros de commande,
-- tables et chevalets.
-- Règles R8.1, R8.2, R9.2, R13.1, R13.2 et R13.4 (docs/BUSINESS_RULES.md).
-- =============================================================================

-- Le même type sert aux horaires et, dès B10, aux commandes.
alter type public.mode_horaire rename to mode_commande;

create type public.code_moyen_paiement as enum (
  'especes', 'orange_money', 'wave', 'carte_bancaire', 'cheque', 'ticket_restaurant', 'autre');

-- -----------------------------------------------------------------------------
-- Moyens de paiement (R9.2)
-- -----------------------------------------------------------------------------
create table public.moyens_paiement (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  code public.code_moyen_paiement not null,
  libelle text not null check (char_length(btrim(libelle)) between 1 and 40),
  actif boolean not null default true,
  position integer not null default 0,
  -- Seules les espèces permettent de recevoir plus que le reste à payer (R9.5).
  rendu_monnaie boolean generated always as (code = 'especes') stored,
  -- Accepté au retrait ou à la livraison des commandes en ligne.
  disponible_marketplace boolean not null default false,
  cree_le timestamptz not null default now(),
  unique (restaurant_id, id)
);
-- Un seul moyen par code, sauf « autre » qui peut être répété.
create unique index moyens_paiement_code on public.moyens_paiement (restaurant_id, code) where code <> 'autre';

-- -----------------------------------------------------------------------------
-- Modes de commande (R8.2)
-- -----------------------------------------------------------------------------
create table public.modes_commande (
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  mode public.mode_commande not null,
  actif boolean not null default false,
  delai_minimum_minutes integer not null default 0 check (delai_minimum_minutes between 0 and 1440),
  -- Livraison uniquement (en unités mineures de la devise du restaurant).
  frais_livraison integer not null default 0 check (frais_livraison between 0 and 1000000000),
  minimum_commande integer not null default 0 check (minimum_commande between 0 and 1000000000),
  zone_livraison text check (char_length(zone_livraison) <= 300),
  maj_le timestamptz not null default now(),
  primary key (restaurant_id, mode)
);
create trigger modes_commande_maj_le before update on public.modes_commande
  for each row execute function prive.definir_maj_le();

-- -----------------------------------------------------------------------------
-- Compteur de numéros par journée de service (R8.1)
-- -----------------------------------------------------------------------------
create table public.compteurs_commandes (
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  jour_service date not null,
  dernier_numero integer not null default 0 check (dernier_numero >= 0),
  primary key (restaurant_id, jour_service)
);

-- -----------------------------------------------------------------------------
-- Tables et chevalets (R13, Premium)
-- -----------------------------------------------------------------------------
create or replace function prive.nouveau_jeton_qr()
returns text
language sql
volatile
set search_path = ''
as $$
  select encode(extensions.gen_random_bytes(16), 'hex');
$$;

create table public.tables_restaurant (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  nom text not null check (char_length(btrim(nom)) between 1 and 30),
  places integer not null default 4 check (places between 1 and 50),
  zone text check (char_length(zone) <= 40),
  actif boolean not null default true,
  qr_jeton text not null unique default prive.nouveau_jeton_qr(),
  cree_le timestamptz not null default now(),
  unique (restaurant_id, id)
);
create unique index tables_restaurant_nom on public.tables_restaurant (restaurant_id, lower(btrim(nom)));

create table public.chevalets (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  numero integer not null check (numero between 1 and 999),
  actif boolean not null default true,
  qr_jeton text not null unique default prive.nouveau_jeton_qr(),
  cree_le timestamptz not null default now(),
  unique (restaurant_id, numero),
  unique (restaurant_id, id)
);

-- -----------------------------------------------------------------------------
-- Règles de formule : tables et chevalets en Premium, livraison en Premium (D10)
-- -----------------------------------------------------------------------------
create or replace function prive.verifier_salle_premium()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not prive.fonctionnalite_active(new.restaurant_id, 'tables_chevalets') then
    raise exception 'Les tables et chevalets sont réservés à la formule Premium' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger tables_restaurant_premium before insert on public.tables_restaurant
  for each row execute function prive.verifier_salle_premium();
create trigger chevalets_premium before insert on public.chevalets
  for each row execute function prive.verifier_salle_premium();

create or replace function prive.verifier_mode_commande()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.mode = 'livraison' and new.actif
     and not prive.fonctionnalite_active(new.restaurant_id, 'livraison') then
    raise exception 'La livraison est réservée à la formule Premium' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger modes_commande_premium before insert or update on public.modes_commande
  for each row execute function prive.verifier_mode_commande();

-- -----------------------------------------------------------------------------
-- Valeurs par défaut d'un nouveau restaurant
-- -----------------------------------------------------------------------------
create or replace function prive.creer_reglages_vente_par_defaut(restaurant uuid, devise_restaurant text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  mobile boolean := devise_restaurant in ('XOF', 'XAF');
begin
  insert into public.moyens_paiement (restaurant_id, code, libelle, actif, position, disponible_marketplace)
  values
    (restaurant, 'especes', 'Espèces', true, 1, true),
    (restaurant, 'orange_money', 'Orange Money', mobile, 2, mobile),
    (restaurant, 'wave', 'Wave', mobile, 3, mobile),
    (restaurant, 'carte_bancaire', 'Carte bancaire', true, 4, false),
    (restaurant, 'cheque', 'Chèque', false, 5, false),
    (restaurant, 'ticket_restaurant', 'Ticket restaurant', false, 6, false)
  on conflict do nothing;
  insert into public.modes_commande (restaurant_id, mode, actif)
  values (restaurant, 'sur_place', true), (restaurant, 'emporter', true),
         (restaurant, 'click_collect', false), (restaurant, 'livraison', false)
  on conflict do nothing;
end;
$$;

create or replace function prive.reglages_vente_nouveau_restaurant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform prive.creer_reglages_vente_par_defaut(new.id, new.devise);
  return new;
end;
$$;

create trigger restaurants_reglages_vente after insert on public.restaurants
  for each row execute function prive.reglages_vente_nouveau_restaurant();

-- Restaurants déjà créés.
do $$
begin
  perform prive.creer_reglages_vente_par_defaut(r.id, r.devise) from public.restaurants r;
end;
$$;

revoke execute on function prive.creer_reglages_vente_par_defaut(uuid, text) from public;
revoke execute on function prive.nouveau_jeton_qr() from public;
grant execute on function prive.nouveau_jeton_qr() to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Droits
-- -----------------------------------------------------------------------------
alter table public.moyens_paiement enable row level security;
alter table public.modes_commande enable row level security;
alter table public.compteurs_commandes enable row level security;
alter table public.tables_restaurant enable row level security;
alter table public.chevalets enable row level security;

create policy moyens_paiement_lecture on public.moyens_paiement for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
create policy moyens_paiement_ajout on public.moyens_paiement for insert to authenticated
  with check ((select prive.a_permission(restaurant_id, 'parametres.modifier')) and code = 'autre');
create policy moyens_paiement_modification on public.moyens_paiement for update to authenticated
  using ((select prive.a_permission(restaurant_id, 'parametres.modifier')))
  with check ((select prive.a_permission(restaurant_id, 'parametres.modifier')));
-- Seuls les moyens ajoutés à la main (« autre ») peuvent être supprimés ; les autres se désactivent.
create policy moyens_paiement_suppression on public.moyens_paiement for delete to authenticated
  using ((select prive.a_permission(restaurant_id, 'parametres.modifier')) and code = 'autre');

create policy modes_commande_lecture on public.modes_commande for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
create policy modes_commande_modification on public.modes_commande for update to authenticated
  using ((select prive.a_permission(restaurant_id, 'parametres.modifier')))
  with check ((select prive.a_permission(restaurant_id, 'parametres.modifier')));

create policy compteurs_lecture on public.compteurs_commandes for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));

create policy tables_lecture on public.tables_restaurant for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
create policy tables_ecriture on public.tables_restaurant for all to authenticated
  using ((select prive.a_permission(restaurant_id, 'parametres.modifier')))
  with check ((select prive.a_permission(restaurant_id, 'parametres.modifier')));
create policy chevalets_lecture on public.chevalets for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
create policy chevalets_ecriture on public.chevalets for all to authenticated
  using ((select prive.a_permission(restaurant_id, 'parametres.modifier')))
  with check ((select prive.a_permission(restaurant_id, 'parametres.modifier')));

revoke all on public.moyens_paiement, public.modes_commande, public.compteurs_commandes,
  public.tables_restaurant, public.chevalets from anon, authenticated;
grant select, delete on public.moyens_paiement to authenticated;
grant insert (restaurant_id, code, libelle, actif, position, disponible_marketplace)
  on public.moyens_paiement to authenticated;
grant update (libelle, actif, position, disponible_marketplace) on public.moyens_paiement to authenticated;
grant select on public.modes_commande to authenticated;
grant update (actif, delai_minimum_minutes, frais_livraison, minimum_commande, zone_livraison)
  on public.modes_commande to authenticated;
-- Le compteur ne s'écrit que par prive.prochain_numero_commande.
grant select on public.compteurs_commandes to authenticated;
grant select, delete on public.tables_restaurant, public.chevalets to authenticated;
grant insert (restaurant_id, nom, places, zone, actif) on public.tables_restaurant to authenticated;
grant update (nom, places, zone, actif) on public.tables_restaurant to authenticated;
grant insert (restaurant_id, numero, actif) on public.chevalets to authenticated;
grant update (numero, actif) on public.chevalets to authenticated;
grant select, insert, update, delete on public.moyens_paiement, public.modes_commande,
  public.compteurs_commandes, public.tables_restaurant, public.chevalets to service_role;

-- -----------------------------------------------------------------------------
-- Fonctions
-- -----------------------------------------------------------------------------
create or replace function public.ordonner_moyens_paiement(restaurant uuid, ordre uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not prive.a_permission(restaurant, 'parametres.modifier') then
    raise exception 'Vous n''avez pas le droit de modifier les paramètres' using errcode = '42501';
  end if;
  update public.moyens_paiement m set position = o.rang
  from unnest(ordre) with ordinality as o(id, rang)
  where m.id = o.id and m.restaurant_id = restaurant;
end;
$$;

-- Journée de service d'un instant : elle commence à heure_debut_journee (R1.4).
create or replace function public.jour_service(restaurant uuid, instant timestamptz default now())
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select ((instant at time zone r.fuseau_horaire) - r.heure_debut_journee)::date
  from public.restaurants r where r.id = restaurant;
$$;

-- Numéro suivant du jour, attribué sous verrou de ligne : deux commandes simultanées
-- ne reçoivent jamais le même numéro (R8.1). Appelée par la création de commande (B10).
create or replace function prive.prochain_numero_commande(restaurant uuid, instant timestamptz default now(),
  out jour date, out numero integer)
language plpgsql
security definer
set search_path = ''
as $$
begin
  jour := public.jour_service(restaurant, instant);
  if jour is null then
    raise exception 'Restaurant introuvable' using errcode = 'P0002';
  end if;
  insert into public.compteurs_commandes as c (restaurant_id, jour_service, dernier_numero)
  values (restaurant, jour, 1)
  on conflict (restaurant_id, jour_service) do update set dernier_numero = c.dernier_numero + 1
  returning c.dernier_numero into numero;
end;
$$;

-- Plan de salle (R13.4). Une table est occupée tant qu'elle a une commande non terminée :
-- les commandes arrivent au bloc B10, qui redéfinit cette fonction.
create or replace function public.etat_tables(restaurant uuid)
returns table (id uuid, nom text, places integer, zone text, occupee boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select t.id, t.nom, t.places, t.zone, false
  from public.tables_restaurant t
  where t.restaurant_id = restaurant and t.actif
  order by t.zone nulls first, t.nom;
$$;

revoke execute on function public.ordonner_moyens_paiement(uuid, uuid[]) from public, anon;
revoke execute on function public.jour_service(uuid, timestamptz) from public, anon;
revoke execute on function prive.prochain_numero_commande(uuid, timestamptz) from public;
revoke execute on function public.etat_tables(uuid) from public, anon;
grant execute on function public.ordonner_moyens_paiement(uuid, uuid[]) to authenticated;
grant execute on function public.jour_service(uuid, timestamptz) to authenticated;
grant execute on function public.etat_tables(uuid) to authenticated;

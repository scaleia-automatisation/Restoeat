-- =============================================================================
-- Bloc B8 : ruptures, plages de disponibilité, horaires et fermetures
-- Règles R6.1 à R6.7 et R7.1 à R7.3 (docs/BUSINESS_RULES.md).
-- Une rupture n'a besoin d'aucune tâche planifiée : elle est active tant que
-- « debut ≤ maintenant < fin » et qu'elle n'a pas été levée.
-- =============================================================================

create type public.cible_rupture as enum ('produit', 'variante', 'choix', 'ingredient');
create type public.mode_horaire as enum ('sur_place', 'emporter', 'click_collect', 'livraison');
create type public.type_fermeture as enum ('exceptionnelle', 'ferie', 'vacances');

create table public.ruptures_stock (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  cible_type public.cible_rupture not null,
  cible_id uuid not null,
  motif text not null check (char_length(btrim(motif)) between 1 and 200),
  debut timestamptz not null default now(),
  -- null : jusqu'à la réactivation manuelle.
  fin timestamptz check (fin is null or fin > debut),
  levee_le timestamptz,
  levee_par uuid references public.utilisateurs (id) on delete set null,
  cree_par uuid references public.utilisateurs (id) on delete set null default auth.uid(),
  cree_le timestamptz not null default now()
);
create index ruptures_actives on public.ruptures_stock (restaurant_id, cible_type, cible_id) where levee_le is null;

create table public.disponibilites_produits (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  produit_id uuid,
  categorie_id uuid,
  -- 1 = lundi … 7 = dimanche
  jours_semaine integer[] not null check (cardinality(jours_semaine) between 1 and 7 and jours_semaine <@ array[1, 2, 3, 4, 5, 6, 7]),
  heure_debut time not null,
  heure_fin time not null check (heure_fin <> heure_debut),
  check ((produit_id is null) <> (categorie_id is null)),
  foreign key (restaurant_id, produit_id) references public.produits (restaurant_id, id) on delete cascade,
  foreign key (restaurant_id, categorie_id) references public.categories (restaurant_id, id) on delete cascade
);
create index disponibilites_restaurant on public.disponibilites_produits (restaurant_id);

create table public.horaires_restaurants (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  mode public.mode_horaire not null,
  jour_semaine integer not null check (jour_semaine between 1 and 7),
  heure_ouverture time not null,
  -- Une fermeture plus tôt que l'ouverture signifie « après minuit ».
  heure_fermeture time not null check (heure_fermeture <> heure_ouverture),
  cree_le timestamptz not null default now()
);
create index horaires_restaurant on public.horaires_restaurants (restaurant_id, mode, jour_semaine);

create table public.fermetures_exceptionnelles (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  type public.type_fermeture not null default 'exceptionnelle',
  debut timestamptz not null,
  fin timestamptz not null check (fin > debut),
  motif text check (char_length(motif) <= 200),
  cree_le timestamptz not null default now()
);
create index fermetures_restaurant on public.fermetures_exceptionnelles (restaurant_id, fin);

-- Fermeture immédiate des commandes en ligne (marketplace, QR codes) jusqu'à une heure donnée.
alter table public.parametres_restaurants
  add column commandes_en_ligne_fermees_jusqu_a timestamptz;

-- -----------------------------------------------------------------------------
-- Droits
-- -----------------------------------------------------------------------------
alter table public.ruptures_stock enable row level security;
alter table public.disponibilites_produits enable row level security;
alter table public.horaires_restaurants enable row level security;
alter table public.fermetures_exceptionnelles enable row level security;

create policy ruptures_lecture on public.ruptures_stock for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
create policy disponibilites_lecture on public.disponibilites_produits for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
create policy disponibilites_ecriture on public.disponibilites_produits for all to authenticated
  using ((select prive.a_permission(restaurant_id, 'catalogue.modifier')))
  with check ((select prive.a_permission(restaurant_id, 'catalogue.modifier')));
create policy horaires_lecture on public.horaires_restaurants for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
create policy horaires_ecriture on public.horaires_restaurants for all to authenticated
  using ((select prive.a_permission(restaurant_id, 'horaires.modifier')))
  with check ((select prive.a_permission(restaurant_id, 'horaires.modifier')));
create policy fermetures_lecture on public.fermetures_exceptionnelles for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
create policy fermetures_ecriture on public.fermetures_exceptionnelles for all to authenticated
  using ((select prive.a_permission(restaurant_id, 'horaires.modifier')))
  with check ((select prive.a_permission(restaurant_id, 'horaires.modifier')));

revoke all on public.ruptures_stock, public.disponibilites_produits, public.horaires_restaurants,
  public.fermetures_exceptionnelles from anon, authenticated;
-- Les ruptures s'écrivent uniquement par les fonctions ci-dessous (historique conservé).
grant select on public.ruptures_stock to authenticated;
grant select, insert, delete on public.disponibilites_produits, public.horaires_restaurants,
  public.fermetures_exceptionnelles to authenticated;
grant select, insert, update, delete on public.ruptures_stock, public.disponibilites_produits,
  public.horaires_restaurants, public.fermetures_exceptionnelles to service_role;

-- -----------------------------------------------------------------------------
-- Heure locale du restaurant
-- -----------------------------------------------------------------------------
create or replace function prive.heure_locale(restaurant uuid, instant timestamptz default now())
returns timestamp
language sql
stable
security definer
set search_path = ''
as $$
  select instant at time zone r.fuseau_horaire from public.restaurants r where r.id = restaurant;
$$;

-- Vrai si une plage (jour, ouverture, fermeture) contient l'heure locale donnée.
-- Une plage qui passe minuit compte aussi pour le début du jour suivant.
create or replace function prive.dans_plage(jour integer, ouverture time, fermeture time, locale timestamp)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
    when ouverture < fermeture then
      extract(isodow from locale)::integer = jour and locale::time >= ouverture and locale::time < fermeture
    else
      (extract(isodow from locale)::integer = jour and locale::time >= ouverture)
      or (extract(isodow from locale)::integer = (jour % 7) + 1 and locale::time < fermeture)
  end;
$$;

-- Le restaurant est-il ouvert pour ce mode à cet instant ? (R7.1)
create or replace function public.restaurant_ouvert(restaurant uuid, mode_service public.mode_horaire,
  instant timestamptz default now())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
      select 1 from public.fermetures_exceptionnelles f
      where f.restaurant_id = restaurant and instant >= f.debut and instant < f.fin)
    and exists (
      select 1 from public.horaires_restaurants h
      where h.restaurant_id = restaurant and h.mode = mode_service
        and prive.dans_plage(h.jour_semaine, h.heure_ouverture, h.heure_fermeture,
                             prive.heure_locale(restaurant, instant)));
$$;

-- Prochaine fermeture d'aujourd'hui (pour « jusqu'à la fermeture ») ; à défaut, la fin de la journée de service.
create or replace function prive.prochaine_fermeture(restaurant uuid, instant timestamptz default now())
returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  locale timestamp := prive.heure_locale(restaurant, instant);
  fuseau text;
  debut_journee time;
  candidat timestamp;
begin
  select r.fuseau_horaire, r.heure_debut_journee into fuseau, debut_journee
  from public.restaurants r where r.id = restaurant;
  select min(case
      when h.heure_ouverture < h.heure_fermeture then date_trunc('day', locale) + h.heure_fermeture
      when locale::time >= h.heure_ouverture then date_trunc('day', locale) + interval '1 day' + h.heure_fermeture
      else date_trunc('day', locale) + h.heure_fermeture
    end) into candidat
  from public.horaires_restaurants h
  where h.restaurant_id = restaurant and h.mode = 'sur_place'
    and prive.dans_plage(h.jour_semaine, h.heure_ouverture, h.heure_fermeture, locale);
  if candidat is null then
    candidat := date_trunc('day', locale - debut_journee) + interval '1 day' + debut_journee;
  end if;
  return candidat at time zone fuseau;
end;
$$;

-- -----------------------------------------------------------------------------
-- Ruptures (R6.1 à R6.3)
-- -----------------------------------------------------------------------------
-- duree : « 1h », « 3h », « fermeture », « journee », « jours » (avec nombre_jours),
-- « manuelle » (jusqu'à réactivation) ou « personnalisee » (avec jusqu_a).
create or replace function public.mettre_en_rupture(restaurant uuid, type_cible public.cible_rupture, cible uuid,
  motif_rupture text, duree text, nombre_jours integer default null, jusqu_a timestamptz default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  fin_rupture timestamptz;
  locale timestamp;
  debut_journee time;
  rupture uuid;
  existe boolean;
begin
  if not prive.a_permission(restaurant, 'catalogue.rupture') then
    raise exception 'Vous n''avez pas le droit de gérer les ruptures' using errcode = '42501';
  end if;
  if type_cible <> 'produit' and not prive.fonctionnalite_active(restaurant, 'ruptures_avancees') then
    raise exception 'Les ruptures de variantes, choix et ingrédients sont réservées à la formule Premium'
      using errcode = 'P0001';
  end if;
  existe := case type_cible
    when 'produit' then exists (select 1 from public.produits where id = cible and restaurant_id = restaurant)
    when 'variante' then exists (select 1 from public.variantes_produits where id = cible and restaurant_id = restaurant)
    when 'choix' then exists (select 1 from public.choix_composition where id = cible and restaurant_id = restaurant)
    when 'ingredient' then exists (select 1 from public.ingredients where id = cible and restaurant_id = restaurant)
  end;
  if not existe then
    raise exception 'Élément introuvable' using errcode = 'P0002';
  end if;

  select r.heure_debut_journee into debut_journee from public.restaurants r where r.id = restaurant;
  locale := prive.heure_locale(restaurant);
  fin_rupture := case duree
    when '1h' then now() + interval '1 hour'
    when '3h' then now() + interval '3 hours'
    when 'fermeture' then prive.prochaine_fermeture(restaurant)
    when 'journee' then (date_trunc('day', locale - debut_journee) + interval '1 day' + debut_journee)
      at time zone (select fuseau_horaire from public.restaurants where id = restaurant)
    when 'jours' then case when nombre_jours between 1 and 60 then now() + make_interval(days => nombre_jours) end
    when 'personnalisee' then case when jusqu_a > now() and jusqu_a < now() + interval '60 days' then jusqu_a end
    when 'manuelle' then null
    else 'epoch'::timestamptz
  end;
  if duree not in ('manuelle') and (fin_rupture is null or fin_rupture <= now()) then
    raise exception 'Durée de rupture invalide' using errcode = '22023';
  end if;

  -- Une seule rupture active par élément : la nouvelle remplace l'ancienne.
  update public.ruptures_stock set levee_le = now(), levee_par = auth.uid()
  where restaurant_id = restaurant and cible_type = type_cible and cible_id = cible and levee_le is null
    and (fin is null or fin > now());
  insert into public.ruptures_stock (restaurant_id, cible_type, cible_id, motif, fin)
  values (restaurant, type_cible, cible, btrim(motif_rupture), fin_rupture)
  returning id into rupture;
  return rupture;
end;
$$;

-- Réactivation manuelle, possible à tout moment (R6.3).
create or replace function public.lever_rupture(rupture uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  restaurant uuid;
begin
  select r.restaurant_id into restaurant from public.ruptures_stock r where r.id = rupture;
  if restaurant is null or not prive.a_permission(restaurant, 'catalogue.rupture') then
    raise exception 'Rupture introuvable' using errcode = 'P0002';
  end if;
  update public.ruptures_stock set levee_le = now(), levee_par = auth.uid()
  where id = rupture and levee_le is null;
end;
$$;

-- -----------------------------------------------------------------------------
-- Ce qui ne peut pas être vendu maintenant, avec la raison (R6.4, R6.5, R6.7)
-- -----------------------------------------------------------------------------
create or replace function public.elements_indisponibles(restaurant uuid, instant timestamptz default now())
returns table (cible_type public.cible_rupture, cible_id uuid, motif text, fin timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  with ruptures as (
    select r.cible_type, r.cible_id, r.motif, r.fin from public.ruptures_stock r
    where r.restaurant_id = restaurant and r.levee_le is null and r.debut <= instant
      and (r.fin is null or r.fin > instant)
  ),
  ingredients_manquants as (
    select r.cible_id as ingredient_id, i.nom, r.fin from ruptures r
    join public.ingredients i on i.id = r.cible_id where r.cible_type = 'ingredient'
  ),
  -- Choix indisponibles : en rupture, désactivés, liés à un ingrédient ou un produit indisponible.
  choix_indisponibles as (
    select r.cible_id, r.motif, r.fin from ruptures r where r.cible_type = 'choix'
    union all
    select c.id, 'Ingrédient en rupture : ' || im.nom, im.fin from public.choix_composition c
    join ingredients_manquants im on im.ingredient_id = c.ingredient_id
    where c.restaurant_id = restaurant
    union all
    select c.id, 'Produit du menu indisponible', r.fin from public.choix_composition c
    join ruptures r on r.cible_type = 'produit' and r.cible_id = c.produit_lie_id
    where c.restaurant_id = restaurant
  ),
  produits_indisponibles as (
    select r.cible_id, r.motif, r.fin from ruptures r where r.cible_type = 'produit'
    union all
    select ip.produit_id, 'Ingrédient en rupture : ' || im.nom, im.fin from public.ingredients_produits ip
    join ingredients_manquants im on im.ingredient_id = ip.ingredient_id
    where ip.restaurant_id = restaurant
    union all
    -- Menu dont une étape obligatoire n'a plus aucun choix disponible.
    select e.produit_id, 'Plus aucun choix pour « ' || e.titre || ' »', null::timestamptz
    from public.etapes_composition e
    where e.restaurant_id = restaurant and e.obligatoire and not exists (
      select 1 from public.choix_composition c
      where c.etape_id = e.id and c.actif and c.id not in (select ci.cible_id from choix_indisponibles ci))
    union all
    -- Hors des plages de vente du produit ou de sa catégorie.
    select p.id, 'Hors des heures de vente', null::timestamptz from public.produits p
    where p.restaurant_id = restaurant and p.archive_le is null
      and exists (select 1 from public.disponibilites_produits d
                  where d.produit_id = p.id or d.categorie_id = p.categorie_id)
      and not exists (
        select 1 from public.disponibilites_produits d
        where (d.produit_id = p.id or d.categorie_id = p.categorie_id)
          and exists (select 1 from unnest(d.jours_semaine) j
                      where prive.dans_plage(j, d.heure_debut, d.heure_fin, prive.heure_locale(restaurant, instant))))
  )
  select distinct on (t, id) t, id, m, f from (
    select 'produit'::public.cible_rupture as t, cible_id as id, motif as m, fin as f from produits_indisponibles
    union all
    select 'choix', cible_id, motif, fin from choix_indisponibles
    union all
    select r.cible_type, r.cible_id, r.motif, r.fin from ruptures r where r.cible_type in ('variante', 'ingredient')
  ) x
  where restaurant in (select prive.restaurants_accessibles())
  order by t, id, f desc nulls first;
$$;

revoke execute on function prive.heure_locale(uuid, timestamptz) from public;
revoke execute on function prive.prochaine_fermeture(uuid, timestamptz) from public;
grant execute on function prive.heure_locale(uuid, timestamptz) to authenticated;
grant execute on function prive.dans_plage(integer, time, time, timestamp) to authenticated;
revoke execute on function public.mettre_en_rupture(uuid, public.cible_rupture, uuid, text, text, integer, timestamptz) from public, anon;
revoke execute on function public.lever_rupture(uuid) from public, anon;
revoke execute on function public.elements_indisponibles(uuid, timestamptz) from public, anon;
grant execute on function public.mettre_en_rupture(uuid, public.cible_rupture, uuid, text, text, integer, timestamptz) to authenticated;
grant execute on function public.lever_rupture(uuid) to authenticated;
grant execute on function public.elements_indisponibles(uuid, timestamptz) to authenticated;
-- Les horaires seront aussi lus par la marketplace (bloc B17).
grant execute on function public.restaurant_ouvert(uuid, public.mode_horaire, timestamptz) to anon, authenticated;

-- Fermeture immédiate des commandes en ligne (null pour rouvrir), avec « horaires.modifier ».
create or replace function public.fermer_commandes_en_ligne(restaurant uuid, jusqu_a timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not prive.a_permission(restaurant, 'horaires.modifier') then
    raise exception 'Vous n''avez pas le droit de modifier les horaires' using errcode = '42501';
  end if;
  if jusqu_a is not null and (jusqu_a <= now() or jusqu_a > now() + interval '60 days') then
    raise exception 'Date de réouverture invalide' using errcode = '22023';
  end if;
  update public.parametres_restaurants set commandes_en_ligne_fermees_jusqu_a = jusqu_a
  where restaurant_id = restaurant;
end;
$$;

revoke execute on function public.fermer_commandes_en_ligne(uuid, timestamptz) from public, anon;
grant execute on function public.fermer_commandes_en_ligne(uuid, timestamptz) to authenticated;

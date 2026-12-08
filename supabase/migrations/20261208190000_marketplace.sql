-- =============================================================================
-- Bloc B17 : découverte et vitrines de la marketplace.
-- Catégories de cuisine et mises en avant (Super Admin), personnalisation de la
-- vitrine (description, photos, cuisines, présence), lecture publique par des
-- fonctions dédiées : aucune table du restaurant n'est ouverte au rôle anonyme.
-- Règles R17.1, R17.2 et R17.9 à R17.11 (docs/BUSINESS_RULES.md).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Catégories de cuisine (gérées par le Super Admin)
-- -----------------------------------------------------------------------------
create table public.categories_cuisine (
  id uuid primary key default gen_random_uuid(),
  nom text not null check (char_length(btrim(nom)) between 1 and 60),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 60),
  position integer not null default 0,
  actif boolean not null default true,
  cree_le timestamptz not null default now()
);
create unique index categories_cuisine_nom on public.categories_cuisine (lower(nom));

insert into public.categories_cuisine (nom, slug, position) values
  ('Africaine', 'africaine', 1),
  ('Sénégalaise', 'senegalaise', 2),
  ('Ivoirienne', 'ivoirienne', 3),
  ('Grillades', 'grillades', 4),
  ('Burgers', 'burgers', 5),
  ('Pizzas', 'pizzas', 6),
  ('Fast-food', 'fast-food', 7),
  ('Poissons et fruits de mer', 'poissons', 8),
  ('Libanaise', 'libanaise', 9),
  ('Asiatique', 'asiatique', 10),
  ('Française', 'francaise', 11),
  ('Pâtisserie et desserts', 'desserts', 12),
  ('Boissons et jus', 'boissons', 13),
  ('Petit-déjeuner', 'petit-dejeuner', 14);

-- Au plus 3 cuisines par restaurant (R17.9).
create table public.restaurants_cuisines (
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  categorie_cuisine_id uuid not null references public.categories_cuisine (id) on delete cascade,
  primary key (restaurant_id, categorie_cuisine_id)
);
create index restaurants_cuisines_categorie on public.restaurants_cuisines (categorie_cuisine_id);

-- -----------------------------------------------------------------------------
-- Vitrine : description et photos (R17.9)
-- -----------------------------------------------------------------------------
alter table public.restaurants
  add column description_vitrine text check (char_length(description_vitrine) <= 1000);

create table public.photos_vitrine (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  chemin text not null check (chemin like restaurant_id::text || '/%'),
  legende text check (char_length(legende) <= 120),
  position integer not null default 0,
  cree_le timestamptz not null default now()
);
create index photos_vitrine_restaurant on public.photos_vitrine (restaurant_id, position);

create or replace function prive.limiter_photos_vitrine()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.restaurants r where r.id = new.restaurant_id for update;
  if (select count(*) from public.photos_vitrine p where p.restaurant_id = new.restaurant_id) >= 8 then
    raise exception 'Huit photos au maximum dans la vitrine' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger photos_vitrine_limite before insert on public.photos_vitrine
  for each row execute function prive.limiter_photos_vitrine();

-- -----------------------------------------------------------------------------
-- Mises en avant (Super Admin, R17.11)
-- -----------------------------------------------------------------------------
create table public.mises_en_avant (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  titre text check (char_length(titre) <= 80),
  position integer not null default 0,
  debut timestamptz not null default now(),
  fin timestamptz,
  cree_par uuid references public.utilisateurs (id) on delete set null default auth.uid(),
  cree_le timestamptz not null default now(),
  check (fin is null or fin > debut)
);
create index mises_en_avant_periode on public.mises_en_avant (debut, fin);

-- -----------------------------------------------------------------------------
-- Sécurité des tables
-- -----------------------------------------------------------------------------
alter table public.categories_cuisine enable row level security;
alter table public.restaurants_cuisines enable row level security;
alter table public.photos_vitrine enable row level security;
alter table public.mises_en_avant enable row level security;

create policy categories_cuisine_lecture_publique on public.categories_cuisine for select to anon
  using (actif);
create policy categories_cuisine_lecture on public.categories_cuisine for select to authenticated
  using (actif or (select prive.est_super_admin()));
create policy categories_cuisine_ajout on public.categories_cuisine for insert to authenticated
  with check ((select prive.est_super_admin()));
create policy categories_cuisine_modification on public.categories_cuisine for update to authenticated
  using ((select prive.est_super_admin())) with check ((select prive.est_super_admin()));
create policy categories_cuisine_suppression on public.categories_cuisine for delete to authenticated
  using ((select prive.est_super_admin()));

create policy restaurants_cuisines_lecture on public.restaurants_cuisines for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()) or (select prive.est_super_admin()));

create policy photos_vitrine_lecture on public.photos_vitrine for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
create policy photos_vitrine_ajout on public.photos_vitrine for insert to authenticated
  with check ((select prive.a_permission(restaurant_id, 'parametres.modifier')));
create policy photos_vitrine_suppression on public.photos_vitrine for delete to authenticated
  using ((select prive.a_permission(restaurant_id, 'parametres.modifier')));

create policy mises_en_avant_lecture on public.mises_en_avant for select to authenticated
  using ((select prive.est_super_admin()));
create policy mises_en_avant_ajout on public.mises_en_avant for insert to authenticated
  with check ((select prive.est_super_admin()));
create policy mises_en_avant_suppression on public.mises_en_avant for delete to authenticated
  using ((select prive.est_super_admin()));

revoke all on public.categories_cuisine, public.restaurants_cuisines, public.photos_vitrine,
  public.mises_en_avant from anon, authenticated;
grant select on public.categories_cuisine to anon, authenticated;
grant insert (nom, slug, position, actif), update (nom, slug, position, actif), delete
  on public.categories_cuisine to authenticated;
grant select on public.restaurants_cuisines to authenticated;
grant select, delete on public.photos_vitrine to authenticated;
grant insert (restaurant_id, chemin, legende, position) on public.photos_vitrine to authenticated;
grant select, delete on public.mises_en_avant to authenticated;
grant insert (restaurant_id, titre, position, debut, fin) on public.mises_en_avant to authenticated;

-- La vitrine se règle depuis l'espace restaurant : présence et description.
grant update (presence_marketplace, description_vitrine) on public.restaurants to authenticated;

-- Cuisines du restaurant : remplacées d'un bloc (au plus 3, catégories actives).
create or replace function public.definir_cuisines_restaurant(restaurant uuid, cuisines uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not prive.a_permission(restaurant, 'parametres.modifier') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  cuisines := coalesce((select array_agg(distinct c) from unnest(cuisines) c where c is not null), '{}');
  if cardinality(cuisines) > 3 then
    raise exception 'Trois cuisines au maximum' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(cuisines) c
             where not exists (select 1 from public.categories_cuisine k where k.id = c and k.actif)) then
    raise exception 'Catégorie de cuisine inconnue' using errcode = '22023';
  end if;
  delete from public.restaurants_cuisines rc where rc.restaurant_id = restaurant;
  insert into public.restaurants_cuisines (restaurant_id, categorie_cuisine_id)
  select restaurant, c from unnest(cuisines) c;
end;
$$;

-- -----------------------------------------------------------------------------
-- Disponibilités sans contrôle d'accès, pour la lecture publique (même calcul
-- que public.elements_indisponibles, qui garde son filtre par restaurant).
-- -----------------------------------------------------------------------------
create or replace function prive.elements_indisponibles(restaurant uuid, instant timestamptz default now())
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
    select e.produit_id, 'Plus aucun choix pour « ' || e.titre || ' »', null::timestamptz
    from public.etapes_composition e
    where e.restaurant_id = restaurant and e.obligatoire and not exists (
      select 1 from public.choix_composition c
      where c.etape_id = e.id and c.actif and c.id not in (select ci.cible_id from choix_indisponibles ci))
    union all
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
  order by t, id, f desc nulls first;
$$;

create or replace function public.elements_indisponibles(restaurant uuid, instant timestamptz default now())
returns table (cible_type public.cible_rupture, cible_id uuid, motif text, fin timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select * from prive.elements_indisponibles(restaurant, instant)
  where restaurant in (select prive.restaurants_accessibles());
$$;

-- -----------------------------------------------------------------------------
-- Lecture publique
-- -----------------------------------------------------------------------------
-- Restaurant visible sur la marketplace (R17.1).
create or replace function prive.visible_marketplace(restaurant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.restaurants r
                 where r.id = restaurant and r.statut = 'actif' and r.presence_marketplace <> 'aucune');
$$;

-- Ouvert maintenant pour au moins un mode actif (sur place, à emporter, click & collect, livraison).
create or replace function prive.ouvert_maintenant(restaurant uuid, instant timestamptz default now())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.modes_commande m
    where m.restaurant_id = restaurant and m.actif
      and public.restaurant_ouvert(restaurant, m.mode, instant));
$$;

-- Recherche sans accents ni majuscules.
create or replace function prive.texte_recherche(texte text)
returns text
language sql
immutable
set search_path = ''
as $$
  select lower(translate(coalesce(texte, ''),
    'ÀÁÂÃÄÅàáâãäåÈÉÊËèéêëÌÍÎÏìíîïÒÓÔÕÖòóôõöÙÚÛÜùúûüÇçÑñŸÿ',
    'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNnYy'));
$$;

-- Liste des restaurants (R17.2) : nom, cuisine, ville, « ouvert maintenant », distance.
create or replace function public.marketplace_restaurants(
  recherche text default null,
  cuisine text default null,
  ville_cherchee text default null,
  latitude_client numeric default null,
  longitude_client numeric default null,
  ouverts_seulement boolean default false,
  limite integer default 60)
returns table (
  slug text,
  nom text,
  ville text,
  logo_chemin text,
  couverture_chemin text,
  cuisines text[],
  ouvert boolean,
  commande_en_ligne boolean,
  distance_km numeric,
  mis_en_avant boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with candidats as (
    select r.*,
      prive.ouvert_maintenant(r.id) as est_ouvert,
      case when latitude_client is not null and longitude_client is not null
             and r.latitude is not null and r.longitude is not null then
        round((6371 * 2 * asin(sqrt(
          power(sin(radians((r.latitude - latitude_client) / 2)), 2)
          + cos(radians(latitude_client)) * cos(radians(r.latitude))
            * power(sin(radians((r.longitude - longitude_client) / 2)), 2))))::numeric, 1)
      end as distance,
      exists (select 1 from public.mises_en_avant m
              where m.restaurant_id = r.id and m.debut <= now() and (m.fin is null or m.fin > now())) as avant
    from public.restaurants r
    where r.statut = 'actif' and r.presence_marketplace <> 'aucune'
      and (nullif(btrim(recherche), '') is null
           or prive.texte_recherche(r.nom) like '%' || prive.texte_recherche(btrim(recherche)) || '%'
           or exists (select 1 from public.restaurants_cuisines rc
                      join public.categories_cuisine k on k.id = rc.categorie_cuisine_id
                      where rc.restaurant_id = r.id
                        and prive.texte_recherche(k.nom) like '%' || prive.texte_recherche(btrim(recherche)) || '%'))
      and (nullif(btrim(cuisine), '') is null
           or exists (select 1 from public.restaurants_cuisines rc
                      join public.categories_cuisine k on k.id = rc.categorie_cuisine_id
                      where rc.restaurant_id = r.id and k.slug = btrim(cuisine) and k.actif))
      and (nullif(btrim(ville_cherchee), '') is null
           or prive.texte_recherche(r.ville) like '%' || prive.texte_recherche(btrim(ville_cherchee)) || '%')
  )
  select c.slug, c.nom, c.ville, c.logo_chemin, c.couverture_chemin,
    coalesce((select array_agg(k.nom order by k.position) from public.restaurants_cuisines rc
              join public.categories_cuisine k on k.id = rc.categorie_cuisine_id
              where rc.restaurant_id = c.id and k.actif), '{}'),
    c.est_ouvert,
    c.presence_marketplace = 'commande'
      and (c.commandes_en_ligne_fermees_jusqu_au is null or c.commandes_en_ligne_fermees_jusqu_au <= now())
      and exists (select 1 from public.modes_commande m where m.restaurant_id = c.id and m.actif
                  and m.mode in ('click_collect', 'livraison')),
    c.distance,
    c.avant
  from candidats c
  where not ouverts_seulement or c.est_ouvert
  order by c.avant desc, c.distance nulls last, c.est_ouvert desc, c.nom
  limit least(greatest(coalesce(limite, 60), 1), 200);
$$;

-- Fiche restaurant (R17.10) : informations, horaires, modes en ligne, carte du jour.
create or replace function public.vitrine_restaurant(slug_restaurant text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r public.restaurants;
  indisponibles uuid[];
begin
  select * into r from public.restaurants x where x.slug = slug_restaurant;
  if r.id is null or not prive.visible_marketplace(r.id) then
    return null;
  end if;
  select coalesce(array_agg(e.cible_id), '{}') into indisponibles
  from prive.elements_indisponibles(r.id) e where e.cible_type = 'produit';

  return jsonb_build_object(
    'restaurant', jsonb_build_object(
      'id', r.id, 'slug', r.slug, 'nom', r.nom, 'description', r.description_vitrine,
      'adresse', r.adresse, 'code_postal', r.code_postal, 'ville', r.ville, 'pays', r.pays,
      'telephone', r.telephone, 'latitude', r.latitude, 'longitude', r.longitude,
      'logo', r.logo_chemin, 'couverture', r.couverture_chemin, 'couleur', r.couleur_principale,
      'devise', r.devise, 'fuseau', r.fuseau_horaire, 'presence', r.presence_marketplace,
      'ouvert', prive.ouvert_maintenant(r.id),
      'commandes_fermees_jusqu_au',
        case when r.commandes_en_ligne_fermees_jusqu_au > now() then r.commandes_en_ligne_fermees_jusqu_au end),
    'cuisines', coalesce((select jsonb_agg(jsonb_build_object('nom', k.nom, 'slug', k.slug) order by k.position)
                          from public.restaurants_cuisines rc
                          join public.categories_cuisine k on k.id = rc.categorie_cuisine_id
                          where rc.restaurant_id = r.id and k.actif), '[]'::jsonb),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('chemin', p.chemin, 'legende', p.legende)
                                         order by p.position, p.cree_le)
                        from public.photos_vitrine p where p.restaurant_id = r.id), '[]'::jsonb),
    'horaires', coalesce((select jsonb_agg(jsonb_build_object('mode', h.mode, 'jour', h.jour_semaine,
                                             'ouverture', to_char(h.heure_ouverture, 'HH24:MI'),
                                             'fermeture', to_char(h.heure_fermeture, 'HH24:MI'))
                                           order by h.mode, h.jour_semaine, h.heure_ouverture)
                          from public.horaires_restaurants h where h.restaurant_id = r.id), '[]'::jsonb),
    'modes', coalesce((select jsonb_agg(jsonb_build_object('mode', m.mode,
                                          'delai_minimum', m.delai_minimum_minutes,
                                          'frais_livraison', m.frais_livraison,
                                          'minimum_commande', m.minimum_commande,
                                          'zone_livraison', m.zone_livraison,
                                          'ouvert', public.restaurant_ouvert(r.id, m.mode, now()))
                                        order by m.mode)
                       from public.modes_commande m where m.restaurant_id = r.id and m.actif), '[]'::jsonb),
    'moyens_paiement', coalesce((select jsonb_agg(mp.libelle order by mp.position)
                                 from public.moyens_paiement mp
                                 where mp.restaurant_id = r.id and mp.actif and mp.disponible_marketplace), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nom', c.nom,
                                               'description', c.description, 'image', c.image_chemin)
                                             order by c.position, c.nom)
                            from public.categories c
                            where c.restaurant_id = r.id and c.actif
                              and exists (select 1 from public.produits p where p.categorie_id = c.id
                                          and p.actif and p.archive_le is null and p.visible_marketplace)),
                           '[]'::jsonb),
    'produits', coalesce((select jsonb_agg(jsonb_build_object(
                                   'id', p.id, 'nom', p.nom, 'description', p.description, 'prix', p.prix,
                                   'image', p.image_chemin, 'categorie_id', p.categorie_id,
                                   'allergenes', to_jsonb(p.allergenes),
                                   'disponible', not (p.id = any (indisponibles)),
                                   'personnalisable',
                                     exists (select 1 from public.variantes_produits v where v.produit_id = p.id and v.actif)
                                     or exists (select 1 from public.etapes_composition e where e.produit_id = p.id))
                                 order by p.position, p.nom)
                          from public.produits p
                          left join public.categories c on c.id = p.categorie_id
                          where p.restaurant_id = r.id and p.actif and p.archive_le is null
                            and p.visible_marketplace and (c.id is null or c.actif)), '[]'::jsonb));
end;
$$;

-- Détail d'un produit : variantes, étapes et choix disponibles (R17.10).
create or replace function public.produit_vitrine(slug_restaurant text, produit uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r public.restaurants;
  p public.produits;
  indisponibles uuid[];
begin
  select * into r from public.restaurants x where x.slug = slug_restaurant;
  if r.id is null or not prive.visible_marketplace(r.id) then
    return null;
  end if;
  select * into p from public.produits x
  where x.id = produit and x.restaurant_id = r.id and x.actif and x.archive_le is null and x.visible_marketplace;
  if p.id is null then
    return null;
  end if;
  select coalesce(array_agg(e.cible_id), '{}') into indisponibles from prive.elements_indisponibles(r.id) e;
  return jsonb_build_object(
    'id', p.id, 'nom', p.nom, 'description', p.description, 'prix', p.prix, 'image', p.image_chemin,
    'allergenes', to_jsonb(p.allergenes), 'disponible', not (p.id = any (indisponibles)),
    'categorie', (select c.nom from public.categories c where c.id = p.categorie_id),
    'variantes', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'nom', v.nom, 'prix', v.prix,
                                              'disponible', not (v.id = any (indisponibles)))
                                            order by v.position, v.nom)
                           from public.variantes_produits v where v.produit_id = p.id and v.actif), '[]'::jsonb),
    'etapes', coalesce((select jsonb_agg(jsonb_build_object(
                                 'id', e.id, 'titre', e.titre, 'description', e.description,
                                 'obligatoire', e.obligatoire, 'choix_min', e.choix_min, 'choix_max', e.choix_max,
                                 'choix', coalesce((select jsonb_agg(jsonb_build_object(
                                                      'id', c.id, 'nom', c.nom, 'prix_supplement', c.prix_supplement,
                                                      'quantite_max', c.quantite_max,
                                                      'disponible', not (c.id = any (indisponibles)))
                                                    order by c.position, c.nom)
                                                    from public.choix_composition c
                                                    where c.etape_id = e.id and c.actif), '[]'::jsonb))
                               order by e.position)
                        from public.etapes_composition e where e.produit_id = p.id), '[]'::jsonb));
end;
$$;

-- Accueil : catégories de cuisine actives et restaurants mis en avant.
create or replace function public.marketplace_accueil()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'cuisines', coalesce((select jsonb_agg(jsonb_build_object('nom', k.nom, 'slug', k.slug,
                                             'restaurants', (select count(*) from public.restaurants_cuisines rc
                                                             join public.restaurants r on r.id = rc.restaurant_id
                                                             where rc.categorie_cuisine_id = k.id
                                                               and r.statut = 'actif' and r.presence_marketplace <> 'aucune'))
                                           order by k.position, k.nom)
                          from public.categories_cuisine k where k.actif), '[]'::jsonb),
    'mis_en_avant', coalesce((select jsonb_agg(jsonb_build_object('slug', r.slug, 'nom', r.nom, 'ville', r.ville,
                                                 'titre', m.titre, 'logo', r.logo_chemin,
                                                 'couverture', r.couverture_chemin,
                                                 'ouvert', prive.ouvert_maintenant(r.id))
                                               order by m.position, m.debut)
                              from public.mises_en_avant m join public.restaurants r on r.id = m.restaurant_id
                              where m.debut <= now() and (m.fin is null or m.fin > now())
                                and r.statut = 'actif' and r.presence_marketplace <> 'aucune'), '[]'::jsonb),
    'villes', coalesce((select jsonb_agg(v order by v) from (
                          select distinct r.ville as v from public.restaurants r
                          where r.statut = 'actif' and r.presence_marketplace <> 'aucune' and r.ville is not null) x),
                       '[]'::jsonb));
$$;

-- -----------------------------------------------------------------------------
-- Droits d'exécution
-- -----------------------------------------------------------------------------
revoke execute on function prive.limiter_photos_vitrine() from public;
revoke execute on function prive.elements_indisponibles(uuid, timestamptz) from public;
revoke execute on function prive.visible_marketplace(uuid) from public;
revoke execute on function prive.ouvert_maintenant(uuid, timestamptz) from public;
revoke execute on function public.definir_cuisines_restaurant(uuid, uuid[]) from public, anon;
grant execute on function public.definir_cuisines_restaurant(uuid, uuid[]) to authenticated;
revoke execute on function public.marketplace_restaurants(text, text, text, numeric, numeric, boolean, integer) from public;
revoke execute on function public.vitrine_restaurant(text) from public;
revoke execute on function public.produit_vitrine(text, uuid) from public;
revoke execute on function public.marketplace_accueil() from public;
grant execute on function public.marketplace_restaurants(text, text, text, numeric, numeric, boolean, integer)
  to anon, authenticated;
grant execute on function public.vitrine_restaurant(text) to anon, authenticated;
grant execute on function public.produit_vitrine(text, uuid) to anon, authenticated;
grant execute on function public.marketplace_accueil() to anon, authenticated;

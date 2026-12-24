-- Horaires d'ouverture des catégories (R6.7) : une catégorie s'ouvre et se ferme toute seule aux jours
-- et heures choisis, dans le fuseau du restaurant. Fermée, elle reste visible avec « Bientôt de retour »
-- et ses produits ne se commandent plus. Aucune tâche planifiée : l'état se calcule à la lecture.
-- Les créneaux sont dans public.disponibilites_produits (categorie_id), qui existe déjà.
-- Une fin à 24:00 signifie « jusqu'à minuit » : 00:00 – 24:00 couvre toute la journée.

-- Catégories qui ont des créneaux, mais aucun à cet instant.
create or replace function prive.categories_fermees(restaurant uuid, instant timestamptz default now())
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select d.categorie_id from public.disponibilites_produits d
  where d.restaurant_id = restaurant and d.categorie_id is not null
  group by d.categorie_id
  having not bool_or(exists (
    select 1 from unnest(d.jours_semaine) j
    where prive.dans_plage(j, d.heure_debut, d.heure_fin, prive.heure_locale(restaurant, instant))));
$$;
revoke execute on function prive.categories_fermees(uuid, timestamptz) from public;

-- Dans combien de secondes la carte change toute seule : début ou fin d'un créneau, fin d'une rupture.
-- Les écrans ouverts se rafraîchissent à ce moment ; une durée ne dépend pas de l'horloge de l'appareil.
create or replace function prive.changement_carte_dans(restaurant uuid, instant timestamptz default now())
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select ceil(extract(epoch from min(x.moment) - instant))::integer from (
    select borne.moment
    from public.restaurants r
    join public.disponibilites_produits d on d.restaurant_id = r.id
    cross join unnest(d.jours_semaine) j
    cross join generate_series(-1, 7) n
    cross join lateral (select (instant at time zone r.fuseau_horaire)::date + n as jour) g
    cross join lateral (values
      ((g.jour + d.heure_debut) at time zone r.fuseau_horaire),
      ((g.jour + case when d.heure_fin < d.heure_debut then 1 else 0 end + d.heure_fin) at time zone r.fuseau_horaire)
    ) as borne (moment)
    where r.id = restaurant and extract(isodow from g.jour)::integer = j
    union all
    select s.fin from public.ruptures_stock s
    where s.restaurant_id = restaurant and s.levee_le is null
  ) x
  where x.moment > instant;
$$;
revoke execute on function prive.changement_carte_dans(uuid, timestamptz) from public;

-- Une catégorie fermée ferme tous ses produits ; un produit garde en plus ses propres plages de vente.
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
    -- La catégorie est fermée à cette heure, quelles que soient les plages du produit.
    select p.id, 'Catégorie fermée à cette heure', null::timestamptz from public.produits p
    where p.restaurant_id = restaurant and p.archive_le is null
      and p.categorie_id in (select prive.categories_fermees(restaurant, instant))
    union all
    -- Hors des plages de vente du produit lui-même.
    select p.id, 'Hors des heures de vente', null::timestamptz from public.produits p
    where p.restaurant_id = restaurant and p.archive_le is null
      and exists (select 1 from public.disponibilites_produits d where d.produit_id = p.id)
      and not exists (
        select 1 from public.disponibilites_produits d
        where d.produit_id = p.id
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

-- Pour la caisse et le catalogue : catégories fermées maintenant et prochain changement.
create or replace function public.etat_carte(restaurant uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'categories_fermees', coalesce((select jsonb_agg(f) from prive.categories_fermees(restaurant) f), '[]'::jsonb),
    'changement_dans', prive.changement_carte_dans(restaurant))
  where restaurant in (select prive.restaurants_accessibles());
$$;
revoke execute on function public.etat_carte(uuid) from public, anon;
grant execute on function public.etat_carte(uuid) to authenticated;

-- Remplace d'un coup les créneaux d'une catégorie ; une liste vide la rend toujours ouverte.
-- Les droits (« catalogue.modifier ») sont ceux de la table : la fonction n'en donne aucun.
create or replace function public.definir_horaires_categorie(categorie uuid, plages jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  restaurant uuid;
begin
  select c.restaurant_id into restaurant from public.categories c where c.id = categorie;
  if restaurant is null or not prive.a_permission(restaurant, 'catalogue.modifier') then
    raise exception 'Catégorie introuvable' using errcode = 'P0002';
  end if;
  if jsonb_typeof(plages) <> 'array' or jsonb_array_length(plages) > 14 then
    raise exception 'Créneaux invalides' using errcode = '22023';
  end if;
  delete from public.disponibilites_produits d where d.categorie_id = categorie;
  insert into public.disponibilites_produits (restaurant_id, categorie_id, jours_semaine, heure_debut, heure_fin)
  select restaurant, categorie,
    array(select distinct j::integer from jsonb_array_elements_text(p -> 'jours') j order by 1),
    (p ->> 'debut')::time, (p ->> 'fin')::time
  from jsonb_array_elements(plages) p;
end;
$$;
revoke execute on function public.definir_horaires_categorie(uuid, jsonb) from public, anon;
grant execute on function public.definir_horaires_categorie(uuid, jsonb) to authenticated;

-- Carte publique : catégories fermées et prochain changement.
create or replace function prive.carte_publique(restaurant uuid, sur_place boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r public.restaurants;
  indisponibles uuid[];
  fermees uuid[];
begin
  select * into r from public.restaurants x where x.id = restaurant;
  if r.id is null or not prive.visible_marketplace(r.id) then
    return null;
  end if;
  select coalesce(array_agg(e.cible_id), '{}') into indisponibles
  from prive.elements_indisponibles(r.id) e where e.cible_type = 'produit';
  select coalesce(array_agg(f), '{}') into fermees from prive.categories_fermees(r.id) f;

  return jsonb_build_object(
    'restaurant', jsonb_build_object(
      'id', r.id, 'slug', r.slug, 'nom', r.nom, 'description', r.description_vitrine,
      'adresse', r.adresse, 'code_postal', r.code_postal, 'ville', r.ville, 'pays', r.pays,
      'telephone', r.telephone, 'latitude', r.latitude, 'longitude', r.longitude,
      'logo', r.logo_chemin, 'couverture', r.couverture_chemin, 'couleur', r.couleur_principale,
      'devise', r.devise, 'fuseau', r.fuseau_horaire, 'presence', r.presence_marketplace,
      'ouvert', prive.ouvert_maintenant(r.id),
      'changement_dans', prive.changement_carte_dans(r.id),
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
                                          'rayon_km', m.rayon_livraison_km,
                                          'modalites_remise', m.modalites_remise,
                                          'ouvert', public.restaurant_ouvert(r.id, m.mode, now()))
                                        order by m.mode)
                       from public.modes_commande m where m.restaurant_id = r.id and m.actif), '[]'::jsonb),
    'moyens_paiement', coalesce((select jsonb_agg(mp.libelle order by mp.position)
                                 from public.moyens_paiement mp
                                 where mp.restaurant_id = r.id and mp.actif and mp.disponible_marketplace), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nom', c.nom,
                                               'description', c.description, 'image', c.image_chemin,
                                               'fermee', c.id = any (fermees))
                                             order by c.position, c.nom)
                            from public.categories c
                            where c.restaurant_id = r.id and c.actif
                              and exists (select 1 from public.produits p where p.categorie_id = c.id
                                          and p.actif and p.archive_le is null and (sur_place or p.visible_marketplace))),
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
                            and (sur_place or p.visible_marketplace) and (c.id is null or c.actif)), '[]'::jsonb));
end;
$$;

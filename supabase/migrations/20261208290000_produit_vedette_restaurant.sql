-- =============================================================================
-- Marketplace : le restaurant choisit lui-même son produit vedette (R17.11).
-- Quand le restaurant est « à la une », la bannière de la marketplace montre, dans l'ordre :
--   1. le produit vedette choisi par le restaurant (Marketplace > Votre vitrine),
--   2. sinon celui que le Super Admin a associé à la mise en avant,
--   3. sinon le premier produit en vente en ligne (avec photo d'abord, dans l'ordre de la carte).
-- Un produit qui n'est plus en vente en ligne est ignoré : le suivant prend le relais.
-- =============================================================================

alter table public.restaurants
  add column produit_vedette_id uuid references public.produits (id) on delete set null;

-- Le produit vedette appartient forcément au restaurant.
create or replace function prive.verifier_produit_vedette_restaurant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.produit_vedette_id is not null
     and new.produit_vedette_id is distinct from old.produit_vedette_id
     and not exists (select 1 from public.produits p
                     where p.id = new.produit_vedette_id and p.restaurant_id = new.id) then
    raise exception 'Ce produit n''appartient pas à votre restaurant' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke execute on function prive.verifier_produit_vedette_restaurant() from public;
create trigger restaurants_produit_vedette before update of produit_vedette_id on public.restaurants
  for each row execute function prive.verifier_produit_vedette_restaurant();

-- Modifiable depuis l'espace restaurant (politique restaurants_modification : « parametres.modifier »).
grant update (produit_vedette_id) on public.restaurants to authenticated;

-- Accueil : le produit de la bannière suit l'ordre ci-dessus ; « source » dit d'où il vient
-- (restaurant, super_admin ou automatique).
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
                                                 'couleur', r.couleur_principale, 'devise', r.devise,
                                                 'ouvert', prive.ouvert_maintenant(r.id),
                                                 'produit', (select jsonb_build_object(
                                                               'id', p.id, 'nom', p.nom, 'prix', p.prix,
                                                               'image', p.image_chemin,
                                                               'source', case
                                                                 when p.id = r.produit_vedette_id then 'restaurant'
                                                                 when p.id = m.produit_id then 'super_admin'
                                                                 else 'automatique' end)
                                                             from public.produits p
                                                             left join public.categories c on c.id = p.categorie_id
                                                             where p.restaurant_id = r.id and p.actif
                                                               and p.archive_le is null and p.visible_marketplace
                                                               and (c.id is null or c.actif)
                                                             order by coalesce(p.id = r.produit_vedette_id, false) desc,
                                                                      coalesce(p.id = m.produit_id, false) desc,
                                                                      (p.image_chemin is not null) desc,
                                                                      c.position nulls last, p.position, p.nom
                                                             limit 1))
                                               order by m.position, m.debut)
                              from public.mises_en_avant m join public.restaurants r on r.id = m.restaurant_id
                              where m.debut <= now() and (m.fin is null or m.fin > now())
                                and r.statut = 'actif' and r.presence_marketplace <> 'aucune'), '[]'::jsonb),
    'villes', coalesce((select jsonb_agg(v order by v) from (
                          select distinct r.ville as v from public.restaurants r
                          where r.statut = 'actif' and r.presence_marketplace <> 'aucune' and r.ville is not null) x),
                       '[]'::jsonb));
$$;
revoke execute on function public.marketplace_accueil() from public;
grant execute on function public.marketplace_accueil() to anon, authenticated;

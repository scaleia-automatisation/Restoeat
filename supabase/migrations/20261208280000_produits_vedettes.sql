-- =============================================================================
-- Marketplace : produit vedette d'une mise en avant (bannière de l'accueil).
-- Le Super Admin peut associer à une mise en avant un produit du restaurant :
-- la bannière de la marketplace montre alors sa photo, son nom et son prix
-- (R17.11, docs/BUSINESS_RULES.md). Sans produit, rien ne change.
-- =============================================================================

alter table public.mises_en_avant
  add column produit_id uuid references public.produits (id) on delete set null;
create index mises_en_avant_produit on public.mises_en_avant (produit_id) where produit_id is not null;

-- Le produit vedette appartient forcément au restaurant mis en avant.
create or replace function prive.verifier_produit_mise_en_avant()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.produit_id is not null and not exists (
    select 1 from public.produits p where p.id = new.produit_id and p.restaurant_id = new.restaurant_id) then
    raise exception 'Ce produit n''appartient pas au restaurant mis en avant' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke execute on function prive.verifier_produit_mise_en_avant() from public;
create trigger mises_en_avant_produit_du_restaurant before insert or update on public.mises_en_avant
  for each row execute function prive.verifier_produit_mise_en_avant();

grant insert (produit_id) on public.mises_en_avant to authenticated;

-- Accueil : chaque mise en avant donne aussi son produit vedette s'il est en vente en ligne
-- (actif, non archivé, visible sur la marketplace, catégorie active), avec la devise du restaurant.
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
                                                 'produit', (select jsonb_build_object('id', p.id, 'nom', p.nom,
                                                                                       'prix', p.prix, 'image', p.image_chemin)
                                                             from public.produits p
                                                             left join public.categories c on c.id = p.categorie_id
                                                             where p.id = m.produit_id and p.actif
                                                               and p.archive_le is null and p.visible_marketplace
                                                               and (c.id is null or c.actif)))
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

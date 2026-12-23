-- Composition d'un produit : texte facultatif montré au client sous le nom du produit, avant les étapes.
alter table public.produits
  add column composition text check (char_length(composition) <= 500);

grant insert (composition), update (composition) on public.produits to authenticated;

-- La vitrine et la borne reçoivent la composition.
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
    'id', p.id, 'nom', p.nom, 'description', p.description,
    'composition', p.composition, 'prix', p.prix, 'image', p.image_chemin,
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
                                                      'quantite_incluse', c.quantite_incluse,
                                                      'prix_quantite_sup', c.prix_quantite_sup,
                                                      'seuil_supplement', c.seuil_supplement,
                                                      'image', prive.image_choix(c.ingredient_id, c.produit_lie_id),
                                                      'disponible', not (c.id = any (indisponibles)))
                                                    order by c.position, c.nom)
                                                    from public.choix_composition c
                                                    where c.etape_id = e.id and c.actif), '[]'::jsonb))
                               order by e.position)
                        from public.etapes_composition e where e.produit_id = p.id), '[]'::jsonb));
end;
$$;

-- La copie d'un produit garde sa composition.
create or replace function public.dupliquer_produit(produit uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  source public.produits%rowtype;
  copie uuid;
begin
  select * into source from public.produits where id = produit and archive_le is null;
  if source.id is null or not prive.a_permission(source.restaurant_id, 'catalogue.modifier') then
    raise exception 'Produit introuvable' using errcode = 'P0002';
  end if;
  insert into public.produits (restaurant_id, categorie_id, nom, description, composition, prix, tva_sur_place_pdm,
    tva_emporter_pdm, image_chemin, temps_preparation_minutes, visible_marketplace, actif,
    imprime_etiquette, allergenes, position)
  values (source.restaurant_id, source.categorie_id, left(source.nom || ' (copie)', 120), source.description,
    source.composition, source.prix, source.tva_sur_place_pdm, source.tva_emporter_pdm, source.image_chemin,
    source.temps_preparation_minutes, source.visible_marketplace, false, source.imprime_etiquette,
    source.allergenes, source.position)
  returning id into copie;

  insert into public.variantes_produits (restaurant_id, produit_id, nom, prix, position, actif)
  select restaurant_id, copie, nom, prix, position, actif from public.variantes_produits where produit_id = produit;
  insert into public.ingredients_produits (restaurant_id, produit_id, ingredient_id)
  select restaurant_id, copie, ingredient_id from public.ingredients_produits where produit_id = produit;
  perform prive.copier_etapes(prive.contenu_etapes(produit), copie);
  return copie;
end;
$$;

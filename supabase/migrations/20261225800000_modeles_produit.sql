-- =============================================================================
-- Modèles de produit : toute la configuration d'un produit, à importer dans un autre (R5.21).
-- La table public.configurations_produits gardait seulement les étapes ; elle garde maintenant aussi les
-- réglages et le produit d'origine. Tout est additif : les anciens modèles et les anciennes fonctions
-- (creer_modele_depuis_produit, appliquer_modele) continuent de marcher.
-- =============================================================================

alter table public.configurations_produits
  -- { categorie_id, temps_preparation_minutes, imprime_etiquette, postes, variantes, ingredients, plages }
  -- null : ancien modèle, qui ne contient que des étapes.
  add column reglages jsonb check (jsonb_typeof(reglages) = 'object'),
  add column produit_origine_id uuid,
  add column maj_le timestamptz not null default now(),
  add foreign key (restaurant_id, produit_origine_id) references public.produits (restaurant_id, id)
    on delete set null (produit_origine_id);
update public.configurations_produits set maj_le = cree_le;
create index configurations_restaurant on public.configurations_produits (restaurant_id);
grant update (reglages, produit_origine_id, maj_le) on public.configurations_produits to authenticated;

-- Réglages d'un produit, hors étapes. Ce qui lui est propre n'y est pas : nom, prix, photo, description,
-- composition, allergènes, TVA, mise en vente.
create or replace function prive.reglages_produit(produit uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'categorie_id', p.categorie_id,
    'temps_preparation_minutes', p.temps_preparation_minutes,
    'imprime_etiquette', p.imprime_etiquette,
    'postes', (select coalesce(jsonb_agg(pp.poste_id order by pp.ordre), '[]'::jsonb)
      from public.produits_postes pp where pp.produit_id = p.id),
    'variantes', (select coalesce(jsonb_agg(jsonb_build_object('nom', v.nom, 'prix', v.prix, 'actif', v.actif)
        order by v.position, v.cree_le), '[]'::jsonb)
      from public.variantes_produits v where v.produit_id = p.id),
    'ingredients', (select coalesce(jsonb_agg(ip.ingredient_id), '[]'::jsonb)
      from public.ingredients_produits ip where ip.produit_id = p.id),
    'plages', (select coalesce(jsonb_agg(jsonb_build_object('jours', d.jours_semaine, 'debut', d.heure_debut,
        'fin', d.heure_fin) order by d.heure_debut), '[]'::jsonb)
      from public.disponibilites_produits d where d.produit_id = p.id))
  from public.produits p where p.id = produit;
$$;
revoke execute on function prive.reglages_produit(uuid) from public;
grant execute on function prive.reglages_produit(uuid) to authenticated;

-- Enregistre toute la configuration d'un produit. Un nom déjà pris est refusé (23505), sauf si
-- « remplacer » est vrai : le modèle de ce nom prend alors la nouvelle configuration.
create or replace function public.enregistrer_modele_produit(produit uuid, nom_modele text,
  remplacer boolean default false)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  restaurant uuid;
  modele uuid;
begin
  select p.restaurant_id into restaurant from public.produits p where p.id = produit and p.archive_le is null;
  if restaurant is null or not prive.a_permission(restaurant, 'catalogue.modifier') then
    raise exception 'Produit introuvable' using errcode = 'P0002';
  end if;
  if not prive.fonctionnalite_active(restaurant, 'duplication_avancee') then
    raise exception 'Les modèles de produit sont réservés à la formule Premium' using errcode = 'P0001';
  end if;
  select c.id into modele from public.configurations_produits c
  where c.restaurant_id = restaurant and lower(btrim(c.nom)) = lower(btrim(nom_modele))
  order by c.maj_le desc limit 1;
  if modele is null then
    insert into public.configurations_produits (restaurant_id, nom, contenu, reglages, produit_origine_id)
    values (restaurant, btrim(nom_modele), prive.contenu_etapes(produit), prive.reglages_produit(produit), produit)
    returning id into modele;
  elsif remplacer then
    update public.configurations_produits c set nom = btrim(nom_modele), contenu = prive.contenu_etapes(produit),
      reglages = prive.reglages_produit(produit), produit_origine_id = produit, maj_le = now()
    where c.id = modele;
  else
    raise exception 'Un modèle porte déjà ce nom' using errcode = '23505';
  end if;
  return modele;
end;
$$;

-- Importe un modèle dans un produit. Chaque partie présente dans le modèle (étapes, postes, variantes,
-- ingrédients, plages de vente, catégorie, temps) remplace celle du produit ; une partie absente du modèle
-- laisse le produit tel quel. Les articles, groupes, postes et catégories du restaurant sont réutilisés,
-- jamais recopiés. Un choix dont l'article ou le produit n'existe plus est laissé de côté : la fonction
-- renvoie le nombre de choix laissés de côté.
create or replace function public.importer_modele_produit(modele uuid, produit uuid)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  source public.configurations_produits%rowtype;
  etapes jsonb;
  avant integer;
  apres integer;
begin
  select * into source from public.configurations_produits where id = modele;
  if source.id is null or not prive.a_permission(source.restaurant_id, 'catalogue.modifier') then
    raise exception 'Modèle introuvable' using errcode = 'P0002';
  end if;
  if not prive.fonctionnalite_active(source.restaurant_id, 'duplication_avancee') then
    raise exception 'Les modèles de produit sont réservés à la formule Premium' using errcode = 'P0001';
  end if;
  -- Le verrou évite qu'un double clic importe deux fois les étapes.
  perform 1 from public.produits p
  where p.id = produit and p.restaurant_id = source.restaurant_id and p.archive_le is null for update;
  if not found then
    raise exception 'Produit introuvable' using errcode = 'P0002';
  end if;

  -- Étapes : seuls restent les choix encore possibles ; un article renommé garde son nouveau nom.
  select coalesce(jsonb_agg(jsonb_set(e.etape, '{choix}', (
      select coalesce(jsonb_agg(case when i.id is null then c.choix
          else jsonb_set(c.choix, '{nom}', to_jsonb(i.nom)) end order by c.rang), '[]'::jsonb)
      from jsonb_array_elements(e.etape -> 'choix') with ordinality as c(choix, rang)
      left join public.ingredients i on i.id = (c.choix ->> 'ingredient_id')::uuid
        and i.restaurant_id = source.restaurant_id
      where (c.choix ->> 'ingredient_id' is null or i.id is not null)
        -- Un produit ne se propose pas lui-même, et un produit archivé ne se propose plus.
        and (c.choix ->> 'produit_lie_id' is null or exists (select 1 from public.produits l
          where l.id = (c.choix ->> 'produit_lie_id')::uuid and l.restaurant_id = source.restaurant_id
            and l.archive_le is null and l.id <> produit))
    )) order by e.rang), '[]'::jsonb),
    coalesce(sum(jsonb_array_length(e.etape -> 'choix')), 0)
  into etapes, avant
  from jsonb_array_elements(source.contenu) with ordinality as e(etape, rang);
  select coalesce(sum(jsonb_array_length(value -> 'choix')), 0) into apres from jsonb_array_elements(etapes);

  if jsonb_array_length(etapes) > 0 then
    delete from public.etapes_composition e where e.produit_id = produit;
    perform prive.copier_etapes(etapes, produit);
  end if;

  if source.reglages is not null then
    update public.produits p set
      categorie_id = coalesce((select c.id from public.categories c
        where c.id = (source.reglages ->> 'categorie_id')::uuid and c.restaurant_id = source.restaurant_id),
        p.categorie_id),
      temps_preparation_minutes = coalesce((source.reglages ->> 'temps_preparation_minutes')::integer,
        p.temps_preparation_minutes),
      imprime_etiquette = coalesce((source.reglages ->> 'imprime_etiquette')::boolean, p.imprime_etiquette)
    where p.id = produit;

    -- Un poste supprimé depuis ne compte pas : s'il n'en reste aucun, le produit garde les siens.
    if exists (select 1 from public.postes_preparation po
        where po.restaurant_id = source.restaurant_id and source.reglages -> 'postes' ? po.id::text) then
      delete from public.produits_postes pp where pp.produit_id = produit;
      insert into public.produits_postes (restaurant_id, produit_id, poste_id, ordre)
      select source.restaurant_id, produit, po.id, x.rang - 1
      from jsonb_array_elements_text(source.reglages -> 'postes') with ordinality as x(poste, rang)
      join public.postes_preparation po on po.id = x.poste::uuid and po.restaurant_id = source.restaurant_id;
    end if;

    if jsonb_array_length(source.reglages -> 'variantes') > 0 then
      delete from public.variantes_produits v where v.produit_id = produit;
      insert into public.variantes_produits (restaurant_id, produit_id, nom, prix, actif, position)
      select source.restaurant_id, produit, x.variante ->> 'nom', (x.variante ->> 'prix')::integer,
        (x.variante ->> 'actif')::boolean, x.rang
      from jsonb_array_elements(source.reglages -> 'variantes') with ordinality as x(variante, rang);
    end if;

    if exists (select 1 from public.ingredients i
        where i.restaurant_id = source.restaurant_id and source.reglages -> 'ingredients' ? i.id::text) then
      delete from public.ingredients_produits ip where ip.produit_id = produit;
      insert into public.ingredients_produits (restaurant_id, produit_id, ingredient_id)
      select source.restaurant_id, produit, i.id from public.ingredients i
      where i.restaurant_id = source.restaurant_id and source.reglages -> 'ingredients' ? i.id::text;
    end if;

    if jsonb_array_length(source.reglages -> 'plages') > 0 then
      delete from public.disponibilites_produits d where d.produit_id = produit;
      insert into public.disponibilites_produits (restaurant_id, produit_id, jours_semaine, heure_debut, heure_fin)
      select source.restaurant_id, produit,
        array(select jour::integer from jsonb_array_elements_text(x.plage -> 'jours') as jour),
        (x.plage ->> 'debut')::time, (x.plage ->> 'fin')::time
      from jsonb_array_elements(source.reglages -> 'plages') as x(plage);
    end if;
  end if;
  return avant - apres;
end;
$$;

revoke execute on function public.enregistrer_modele_produit(uuid, text, boolean) from public, anon;
revoke execute on function public.importer_modele_produit(uuid, uuid) from public, anon;
grant execute on function public.enregistrer_modele_produit(uuid, text, boolean) to authenticated;
grant execute on function public.importer_modele_produit(uuid, uuid) to authenticated;

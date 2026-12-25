-- =============================================================================
-- Produits : suppression définitive, en plus de l'archivage (R5.22).
-- Articles : archivage et restauration, en plus de la suppression qui existait (R5.23).
--
-- Les commandes passées gardent le nom, la variante, le prix et la TVA recopiés dans leurs lignes :
-- seul leur lien vers le produit devient null (clés étrangères « on delete set null »).
-- La table reste sans droit DELETE : la suppression passe uniquement par cette fonction.
-- =============================================================================
create or replace function public.supprimer_produit(produit uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  cible public.produits%rowtype;
  menus text;
begin
  -- Le verrou empêche une commande de prendre le produit pendant la suppression.
  select * into cible from public.produits p where p.id = produit for update;
  if cible.id is null or not prive.a_permission(cible.restaurant_id, 'catalogue.modifier') then
    raise exception 'Produit introuvable' using errcode = 'P0002';
  end if;

  -- La cuisine a encore besoin du produit (postes, étiquettes), commandes programmées comprises.
  -- Une commande jamais terminée, oubliée depuis plus d'un jour, ne bloque pas.
  if exists (
    select 1 from public.commandes c
    join public.lignes_commande l on l.commande_id = c.id
    where c.restaurant_id = cible.restaurant_id and c.statut not in ('servie', 'recuperee', 'annulee')
      and greatest(c.jour_service, public.jour_service(cible.restaurant_id, coalesce(c.programmee_pour, c.heure_souhaitee)))
        >= public.jour_service(cible.restaurant_id) - 1
      and (l.produit_id = produit or exists (
        select 1 from public.options_lignes_commande o where o.ligne_id = l.id and o.produit_lie_id = produit))
  ) then
    raise exception 'Ce produit est dans une commande en cours. Terminez-la avant de le supprimer.'
      using errcode = 'P0001';
  end if;

  -- Un menu ne perd jamais un choix sans que le restaurant le sache.
  select string_agg(m.libelle, ', ' order by m.libelle) into menus from (
    select distinct '« ' || p.nom || ' »' || case when p.archive_le is null then '' else ' (archivé)' end as libelle
    from public.choix_composition ch
    join public.etapes_composition e on e.id = ch.etape_id
    join public.produits p on p.id = e.produit_id
    where ch.restaurant_id = cible.restaurant_id and ch.produit_lie_id = produit and p.id <> produit) m;
  if menus is not null then
    raise exception 'Ce produit est proposé dans %. Retirez-le de ses étapes avant de le supprimer.', menus
      using errcode = 'P0001';
  end if;

  -- Les ruptures désignent leur cible sans clé étrangère.
  delete from public.ruptures_stock r
  where r.restaurant_id = cible.restaurant_id and (
    (r.cible_type = 'produit' and r.cible_id = produit)
    or (r.cible_type = 'variante' and r.cible_id in (
      select v.id from public.variantes_produits v where v.produit_id = produit))
    or (r.cible_type = 'choix' and r.cible_id in (
      select ch.id from public.choix_composition ch
      join public.etapes_composition e on e.id = ch.etape_id where e.produit_id = produit)));
  delete from public.produits p where p.id = produit;

  insert into public.journaux_activite (restaurant_id, acteur_id, acteur_type, action, cible_table, cible_id, details)
  values (cible.restaurant_id, (select auth.uid()), 'utilisateur', 'produit.supprime', 'produits', produit,
    jsonb_build_object('nom', cible.nom, 'prix', cible.prix));
end;
$$;
revoke execute on function public.supprimer_produit(uuid) from public, anon;
grant execute on function public.supprimer_produit(uuid) to authenticated;

-- =============================================================================
-- Articles archivés. L'article garde ses groupes, ses étapes et ses prix : ses choix sont seulement
-- désactivés, donc retirés de la caisse, de la borne et du menu en ligne, qui ne lisent que les choix
-- actifs. « retire_par_archive » retient lesquels remettre à la restauration.
-- =============================================================================
alter table public.ingredients add column archive_le timestamptz;
alter table public.choix_composition
  add column retire_par_archive boolean not null default false,
  add constraint choix_archive_inactif check (not (retire_par_archive and actif));

-- Le nom d'un article archivé redevient libre.
drop index public.ingredients_nom;
create unique index ingredients_nom on public.ingredients (restaurant_id, lower(nom)) where archive_le is null;

create or replace function prive.article_nomme(restaurant uuid, nom_article text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  article uuid;
begin
  insert into public.ingredients (restaurant_id, nom) values (restaurant, btrim(nom_article))
  on conflict (restaurant_id, lower(nom)) where archive_le is null do nothing
  returning id into article;
  if article is null then
    select i.id into article from public.ingredients i
    where i.restaurant_id = restaurant and lower(i.nom) = lower(btrim(nom_article)) and i.archive_le is null;
  end if;
  return article;
end;
$$;
revoke execute on function prive.article_nomme(uuid, text) from public;

-- Un choix copié (duplication, modèle, groupe) dont l'article est archivé attend lui aussi la restauration.
-- Le nom place ce déclencheur après « choix_article », qui donne son article au choix.
create or replace function prive.choix_article_archive()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.ingredients i where i.id = new.ingredient_id and i.archive_le is not null) then
    new.actif := false;
    new.retire_par_archive := true;
  end if;
  return new;
end;
$$;
create trigger choix_article_archive before insert on public.choix_composition
  for each row when (new.ingredient_id is not null) execute function prive.choix_article_archive();

-- Un modèle retient le choix comme actif : il l'est de nouveau dès que l'article est restauré.
create or replace function prive.contenu_etapes(produit uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'type', e.type, 'titre', e.titre, 'description', e.description, 'obligatoire', e.obligatoire,
    'choix_min', e.choix_min, 'choix_max', e.choix_max,
    'choix', (select coalesce(jsonb_agg(jsonb_build_object(
        'nom', c.nom, 'prix_supplement', c.prix_supplement, 'quantite_max', c.quantite_max,
        'produit_lie_id', c.produit_lie_id, 'ingredient_id', c.ingredient_id,
        'actif', c.actif or c.retire_par_archive,
        'groupe_id', c.groupe_id, 'quantite_incluse', c.quantite_incluse,
        'prix_quantite_sup', c.prix_quantite_sup, 'seuil_supplement', c.seuil_supplement)
        order by c.position, c.cree_le), '[]'::jsonb)
      from public.choix_composition c where c.etape_id = e.id)
  ) order by e.position), '[]'::jsonb)
  from public.etapes_composition e where e.produit_id = produit;
$$;

-- Ajouter un groupe à une étape laisse de côté ses articles archivés.
create or replace function public.ajouter_articles_etape(etape uuid, articles uuid[], groupe uuid default null)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  restaurant uuid;
  depart integer;
  liste uuid[] := articles;
  nombre integer;
begin
  -- Le verrou évite qu'un double clic ajoute deux fois les mêmes articles.
  select e.restaurant_id into restaurant from public.etapes_composition e where e.id = etape for update;
  if restaurant is null then
    raise exception 'Étape introuvable' using errcode = 'P0002';
  end if;
  if liste is null then
    select array_agg(a.ingredient_id order by a.cree_le, a.ingredient_id) into liste
    from public.articles_groupes a where a.groupe_id = groupe and a.restaurant_id = restaurant;
  end if;
  update public.choix_composition c set groupe_id = groupe
  where c.etape_id = etape and groupe is not null and c.groupe_id is null and c.ingredient_id = any(liste);

  select coalesce(max(c.position), 0) into depart from public.choix_composition c where c.etape_id = etape;
  insert into public.choix_composition (restaurant_id, etape_id, nom, ingredient_id, groupe_id,
    prix_supplement, quantite_incluse, quantite_max, prix_quantite_sup, seuil_supplement, position)
  select restaurant, etape, i.nom, i.id, groupe, 0, 1, 1, 0, 2, depart + row_number() over (order by l.rang)
  from (select x.article, min(x.rang) as rang from unnest(liste) with ordinality as x(article, rang)
        group by x.article) l
  join public.ingredients i on i.id = l.article and i.restaurant_id = restaurant and i.archive_le is null
  where not exists (select 1 from public.choix_composition c where c.etape_id = etape and c.ingredient_id = i.id);
  get diagnostics nombre = row_count;
  return nombre;
end;
$$;

create or replace function public.archiver_article(article uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  cible public.ingredients%rowtype;
begin
  select * into cible from public.ingredients i where i.id = article for update;
  if cible.id is null or not prive.a_permission(cible.restaurant_id, 'catalogue.modifier') then
    raise exception 'Article introuvable' using errcode = 'P0002';
  end if;
  if cible.archive_le is not null then
    return;
  end if;
  update public.ingredients i set archive_le = now() where i.id = article;
  update public.choix_composition c set actif = false, retire_par_archive = true
  where c.restaurant_id = cible.restaurant_id and c.ingredient_id = article and c.actif;
  -- Sa rupture n'a plus d'objet : elle bloquerait des produits sans qu'on voie pourquoi.
  update public.ruptures_stock r set levee_le = now(), levee_par = (select auth.uid())
  where r.restaurant_id = cible.restaurant_id and r.cible_type = 'ingredient' and r.cible_id = article
    and r.levee_le is null;
end;
$$;

-- Remet l'article dans ses groupes et ses étapes. Refusé (23505) si un autre article a pris son nom.
create or replace function public.restaurer_article(article uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  cible public.ingredients%rowtype;
begin
  select * into cible from public.ingredients i where i.id = article for update;
  if cible.id is null or cible.archive_le is null
     or not prive.a_permission(cible.restaurant_id, 'catalogue.modifier') then
    raise exception 'Article introuvable' using errcode = 'P0002';
  end if;
  update public.ingredients i set archive_le = null where i.id = article;
  update public.choix_composition c set actif = true, retire_par_archive = false
  where c.restaurant_id = cible.restaurant_id and c.ingredient_id = article and c.retire_par_archive;
end;
$$;
revoke execute on function public.archiver_article(uuid) from public, anon;
revoke execute on function public.restaurer_article(uuid) from public, anon;
grant execute on function public.archiver_article(uuid) to authenticated;
grant execute on function public.restaurer_article(uuid) to authenticated;

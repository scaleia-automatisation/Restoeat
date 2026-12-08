-- =============================================================================
-- Bloc B6 : catalogue (catégories, produits, images, TVA, ordre, duplication)
-- Règles R5.1 à R5.4, R5.8, R5.9 (docs/BUSINESS_RULES.md).
-- Les taux de TVA sont en pour dix mille (1800 = 18 %, 1925 = 19,25 %) : certains pays
-- de la zone CFA ont des taux à deux décimales.
-- =============================================================================

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  nom text not null check (char_length(btrim(nom)) between 1 and 80),
  description text check (char_length(description) <= 500),
  image_chemin text check (image_chemin is null or image_chemin like restaurant_id::text || '/%'),
  icone text check (char_length(icone) <= 40),
  position integer not null default 0,
  actif boolean not null default true,
  temps_preparation_minutes integer check (temps_preparation_minutes between 0 and 600),
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now(),
  unique (restaurant_id, id)
);

create index categories_restaurant on public.categories (restaurant_id, position);
create trigger categories_maj_le before update on public.categories
  for each row execute function prive.definir_maj_le();

create table public.produits (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  organisation_id uuid references public.organisations (id) on delete set null,
  categorie_id uuid,
  nom text not null check (char_length(btrim(nom)) between 1 and 120),
  description text check (char_length(description) <= 1000),
  prix integer not null default 0 check (prix between 0 and 1000000000),
  tva_sur_place_pdm integer not null default 0 check (tva_sur_place_pdm between 0 and 10000),
  tva_emporter_pdm integer not null default 0 check (tva_emporter_pdm between 0 and 10000),
  image_chemin text check (image_chemin is null or image_chemin like restaurant_id::text || '/%'),
  temps_preparation_minutes integer check (temps_preparation_minutes between 0 and 600),
  visible_marketplace boolean not null default true,
  actif boolean not null default true,
  imprime_etiquette boolean not null default false,
  allergenes text[] not null default '{}' check (cardinality(allergenes) <= 20),
  position integer not null default 0,
  archive_le timestamptz,
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now(),
  -- La catégorie appartient forcément au même restaurant que le produit.
  foreign key (restaurant_id, categorie_id) references public.categories (restaurant_id, id)
    on delete set null (categorie_id)
);

create index produits_restaurant on public.produits (restaurant_id, categorie_id, position)
  where archive_le is null;
create trigger produits_maj_le before update on public.produits
  for each row execute function prive.definir_maj_le();

-- Une catégorie ne se supprime que si elle ne contient plus de produit (archivés exclus, R5.2).
create or replace function prive.refuser_suppression_categorie_non_vide()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Suppression du restaurant entier : tout part avec lui.
  if not exists (select 1 from public.restaurants r where r.id = old.restaurant_id) then
    return old;
  end if;
  if exists (select 1 from public.produits p where p.categorie_id = old.id and p.archive_le is null) then
    raise exception 'Cette catégorie contient encore des produits' using errcode = 'P0001';
  end if;
  return old;
end;
$$;

create trigger categories_suppression_si_vide before delete on public.categories
  for each row execute function prive.refuser_suppression_categorie_non_vide();

-- Un produit archivé n'est jamais réactivé par erreur : on le réactive en le désarchivant.
alter table public.produits add constraint produits_archive_inactif
  check (archive_le is null or not actif);

-- -----------------------------------------------------------------------------
-- Droits : toute l'équipe lit le catalogue (prise de commande) ; seuls ceux qui ont
-- « catalogue.modifier » le changent.
-- -----------------------------------------------------------------------------
alter table public.categories enable row level security;
alter table public.produits enable row level security;

create policy categories_lecture on public.categories for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
create policy categories_ajout on public.categories for insert to authenticated
  with check ((select prive.a_permission(restaurant_id, 'catalogue.modifier')));
create policy categories_modification on public.categories for update to authenticated
  using ((select prive.a_permission(restaurant_id, 'catalogue.modifier')))
  with check ((select prive.a_permission(restaurant_id, 'catalogue.modifier')));
create policy categories_suppression on public.categories for delete to authenticated
  using ((select prive.a_permission(restaurant_id, 'catalogue.modifier')));

create policy produits_lecture on public.produits for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
create policy produits_ajout on public.produits for insert to authenticated
  with check ((select prive.a_permission(restaurant_id, 'catalogue.modifier')));
create policy produits_modification on public.produits for update to authenticated
  using ((select prive.a_permission(restaurant_id, 'catalogue.modifier')))
  with check ((select prive.a_permission(restaurant_id, 'catalogue.modifier')));

revoke all on public.categories, public.produits from anon, authenticated;
grant select on public.categories, public.produits to authenticated;
grant insert (restaurant_id, nom, description, image_chemin, icone, position, actif, temps_preparation_minutes)
  on public.categories to authenticated;
grant update (nom, description, image_chemin, icone, position, actif, temps_preparation_minutes)
  on public.categories to authenticated;
grant delete on public.categories to authenticated;
grant insert (restaurant_id, categorie_id, nom, description, prix, tva_sur_place_pdm, tva_emporter_pdm,
  image_chemin, temps_preparation_minutes, visible_marketplace, actif, imprime_etiquette, allergenes, position)
  on public.produits to authenticated;
-- Un produit n'est jamais supprimé (il reste dans l'historique des commandes) : on l'archive.
grant update (categorie_id, nom, description, prix, tva_sur_place_pdm, tva_emporter_pdm, image_chemin,
  temps_preparation_minutes, visible_marketplace, actif, imprime_etiquette, allergenes, position, archive_le)
  on public.produits to authenticated;
grant select, insert, update, delete on public.categories, public.produits to service_role;

-- -----------------------------------------------------------------------------
-- Catégories proposées à la création d'un restaurant (R5.1)
-- -----------------------------------------------------------------------------
create or replace function prive.creer_categories_par_defaut()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.categories (restaurant_id, nom, position)
  select new.id, nom, ordinality::integer
  from unnest(array['Entrées', 'Plats', 'Burgers', 'Pizzas', 'Sandwichs', 'Accompagnements', 'Frites',
    'Boissons', 'Desserts', 'Menus', 'Sauces', 'Suppléments', 'Autres']) with ordinality as nom;
  return new;
end;
$$;

create trigger restaurants_categories_par_defaut after insert on public.restaurants
  for each row execute function prive.creer_categories_par_defaut();

-- -----------------------------------------------------------------------------
-- Ordre d'affichage : la liste reçue donne la nouvelle position de chaque élément.
-- -----------------------------------------------------------------------------
create or replace function public.ordonner_categories(restaurant uuid, ordre uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not prive.a_permission(restaurant, 'catalogue.modifier') then
    raise exception 'Vous n''avez pas le droit de modifier le catalogue' using errcode = '42501';
  end if;
  update public.categories c set position = o.rang
  from unnest(ordre) with ordinality as o(id, rang)
  where c.id = o.id and c.restaurant_id = restaurant;
end;
$$;

create or replace function public.ordonner_produits(restaurant uuid, ordre uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not prive.a_permission(restaurant, 'catalogue.modifier') then
    raise exception 'Vous n''avez pas le droit de modifier le catalogue' using errcode = '42501';
  end if;
  update public.produits p set position = o.rang
  from unnest(ordre) with ordinality as o(id, rang)
  where p.id = o.id and p.restaurant_id = restaurant;
end;
$$;

-- -----------------------------------------------------------------------------
-- Duplication d'un produit (R5.8) : une copie indépendante, désactivée, placée juste après.
-- Le bloc B7 complète cette fonction avec les étapes, choix et variantes.
-- -----------------------------------------------------------------------------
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
  insert into public.produits (restaurant_id, categorie_id, nom, description, prix, tva_sur_place_pdm,
    tva_emporter_pdm, image_chemin, temps_preparation_minutes, visible_marketplace, actif,
    imprime_etiquette, allergenes, position)
  values (source.restaurant_id, source.categorie_id, left(source.nom || ' (copie)', 120), source.description,
    source.prix, source.tva_sur_place_pdm, source.tva_emporter_pdm, source.image_chemin,
    source.temps_preparation_minutes, source.visible_marketplace, false, source.imprime_etiquette,
    source.allergenes, source.position)
  returning id into copie;
  return copie;
end;
$$;

revoke execute on function public.ordonner_categories(uuid, uuid[]) from public, anon;
revoke execute on function public.ordonner_produits(uuid, uuid[]) from public, anon;
revoke execute on function public.dupliquer_produit(uuid) from public, anon;
grant execute on function public.ordonner_categories(uuid, uuid[]) to authenticated;
grant execute on function public.ordonner_produits(uuid, uuid[]) to authenticated;
grant execute on function public.dupliquer_produit(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Images : bucket « images » en lecture publique ; écriture limitée au dossier du restaurant
-- pour ceux qui modifient le catalogue (docs/SECURITY.md). Ignoré si Storage est absent.
-- -----------------------------------------------------------------------------
-- Le premier dossier du chemin est l'identifiant du restaurant.
create or replace function prive.peut_ecrire_image(chemin text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  dossier text := split_part(chemin, '/', 1);
begin
  if dossier !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return prive.a_permission(dossier::uuid, 'catalogue.modifier')
      or prive.a_permission(dossier::uuid, 'parametres.modifier');
end;
$$;

revoke execute on function prive.peut_ecrire_image(text) from public;
grant execute on function prive.peut_ecrire_image(text) to authenticated;

do $$
begin
  if to_regclass('storage.buckets') is null then
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('images', 'images', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

  execute $p$
    create policy images_ajout on storage.objects for insert to authenticated
    with check (bucket_id = 'images' and (select prive.peut_ecrire_image(name)))
  $p$;
  execute $p$
    create policy images_modification on storage.objects for update to authenticated
    using (bucket_id = 'images' and (select prive.peut_ecrire_image(name)))
  $p$;
  execute $p$
    create policy images_suppression on storage.objects for delete to authenticated
    using (bucket_id = 'images' and (select prive.peut_ecrire_image(name)))
  $p$;
end;
$$;

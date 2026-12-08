-- =============================================================================
-- Bloc B7 : variantes, étapes de composition, choix, ingrédients, modèles de configuration
-- Règles R5.5 à R5.8 (docs/BUSINESS_RULES.md).
-- Essentielle : une seule étape de suppléments simples par produit (facultative, quantité 1).
-- Premium : jusqu'à 15 étapes, obligatoires ou non, quantités, menus (produits liés),
-- variantes et ingrédients (« variantes_ingredients »), modèles (« duplication_avancee »).
-- =============================================================================

alter table public.produits add constraint produits_restaurant_id_unique unique (restaurant_id, id);

create type public.type_etape as enum ('supplements', 'composition');

create table public.variantes_produits (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  produit_id uuid not null,
  nom text not null check (char_length(btrim(nom)) between 1 and 60),
  prix integer not null check (prix between 0 and 1000000000),
  position integer not null default 0,
  actif boolean not null default true,
  cree_le timestamptz not null default now(),
  foreign key (restaurant_id, produit_id) references public.produits (restaurant_id, id) on delete cascade
);
create index variantes_produit on public.variantes_produits (produit_id, position);

create table public.etapes_composition (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  produit_id uuid not null,
  type public.type_etape not null default 'supplements',
  titre text not null check (char_length(btrim(titre)) between 1 and 80),
  description text check (char_length(description) <= 300),
  obligatoire boolean not null default false,
  choix_min integer not null default 0 check (choix_min between 0 and 50),
  -- null : autant de choix que l'on veut.
  choix_max integer check (choix_max between 1 and 50),
  position integer not null check (position between 1 and 15),
  cree_le timestamptz not null default now(),
  unique (restaurant_id, id),
  unique (produit_id, position) deferrable initially deferred,
  check (choix_max is null or choix_min <= choix_max),
  check (not obligatoire or choix_min >= 1),
  foreign key (restaurant_id, produit_id) references public.produits (restaurant_id, id) on delete cascade
);

create table public.ingredients (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  nom text not null check (char_length(btrim(nom)) between 1 and 80),
  actif boolean not null default true,
  cree_le timestamptz not null default now(),
  unique (restaurant_id, id)
);
create unique index ingredients_nom on public.ingredients (restaurant_id, lower(nom));

create table public.ingredients_produits (
  restaurant_id uuid not null,
  produit_id uuid not null,
  ingredient_id uuid not null,
  primary key (produit_id, ingredient_id),
  foreign key (restaurant_id, produit_id) references public.produits (restaurant_id, id) on delete cascade,
  foreign key (restaurant_id, ingredient_id) references public.ingredients (restaurant_id, id) on delete cascade
);

create table public.choix_composition (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  etape_id uuid not null,
  nom text not null check (char_length(btrim(nom)) between 1 and 80),
  prix_supplement integer not null default 0 check (prix_supplement between 0 and 1000000000),
  quantite_max integer not null default 1 check (quantite_max between 1 and 20),
  produit_lie_id uuid,
  ingredient_id uuid,
  position integer not null default 0,
  actif boolean not null default true,
  cree_le timestamptz not null default now(),
  foreign key (restaurant_id, etape_id) references public.etapes_composition (restaurant_id, id) on delete cascade,
  foreign key (restaurant_id, produit_lie_id) references public.produits (restaurant_id, id)
    on delete set null (produit_lie_id),
  foreign key (restaurant_id, ingredient_id) references public.ingredients (restaurant_id, id)
    on delete set null (ingredient_id)
);
create index choix_etape on public.choix_composition (etape_id, position);

create table public.configurations_produits (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  nom text not null check (char_length(btrim(nom)) between 1 and 80),
  -- Copie des étapes et de leurs choix : [{type, titre, description, obligatoire, choix_min, choix_max, choix: [...]}]
  contenu jsonb not null check (jsonb_typeof(contenu) = 'array'),
  cree_le timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Règles des formules (vérifiées par la base, quelle que soit l'interface)
-- -----------------------------------------------------------------------------
create or replace function prive.verifier_etape()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if prive.fonctionnalite_active(new.restaurant_id, 'compositions_avancees') then
    return new;
  end if;
  if new.type <> 'supplements' or new.obligatoire or new.choix_min > 0 then
    raise exception 'Les étapes de composition sont réservées à la formule Premium' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.etapes_composition e where e.produit_id = new.produit_id and e.id <> new.id) then
    raise exception 'En formule Essentielle, un produit a une seule liste de suppléments' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger etapes_formule before insert or update on public.etapes_composition
  for each row execute function prive.verifier_etape();

create or replace function prive.verifier_choix()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.quantite_max > 1 or new.produit_lie_id is not null)
     and not prive.fonctionnalite_active(new.restaurant_id, 'compositions_avancees') then
    raise exception 'Les quantités et les menus sont réservés à la formule Premium' using errcode = 'P0001';
  end if;
  if new.ingredient_id is not null and not prive.fonctionnalite_active(new.restaurant_id, 'variantes_ingredients') then
    raise exception 'Les ingrédients sont réservés à la formule Premium' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger choix_formule before insert or update on public.choix_composition
  for each row execute function prive.verifier_choix();

create or replace function prive.verifier_fonctionnalite_variantes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not prive.fonctionnalite_active(new.restaurant_id, 'variantes_ingredients') then
    raise exception 'Les variantes et ingrédients sont réservés à la formule Premium' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger variantes_formule before insert on public.variantes_produits
  for each row execute function prive.verifier_fonctionnalite_variantes();
create trigger ingredients_formule before insert on public.ingredients
  for each row execute function prive.verifier_fonctionnalite_variantes();
create trigger ingredients_produits_formule before insert on public.ingredients_produits
  for each row execute function prive.verifier_fonctionnalite_variantes();

create or replace function prive.verifier_fonctionnalite_modeles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not prive.fonctionnalite_active(new.restaurant_id, 'duplication_avancee') then
    raise exception 'Les modèles de configuration sont réservés à la formule Premium' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger configurations_formule before insert on public.configurations_produits
  for each row execute function prive.verifier_fonctionnalite_modeles();

-- -----------------------------------------------------------------------------
-- Droits : lecture par l'équipe, écriture avec « catalogue.modifier »
-- -----------------------------------------------------------------------------
do $$
declare
  nom_table text;
begin
  foreach nom_table in array array['variantes_produits', 'etapes_composition', 'choix_composition',
    'ingredients', 'ingredients_produits', 'configurations_produits'] loop
    execute format('alter table public.%I enable row level security', nom_table);
    execute format('create policy %I on public.%I for select to authenticated
      using (restaurant_id in (select prive.restaurants_accessibles()))', nom_table || '_lecture', nom_table);
    execute format('create policy %I on public.%I for insert to authenticated
      with check ((select prive.a_permission(restaurant_id, ''catalogue.modifier'')))', nom_table || '_ajout', nom_table);
    execute format('create policy %I on public.%I for update to authenticated
      using ((select prive.a_permission(restaurant_id, ''catalogue.modifier'')))
      with check ((select prive.a_permission(restaurant_id, ''catalogue.modifier'')))', nom_table || '_modification', nom_table);
    execute format('create policy %I on public.%I for delete to authenticated
      using ((select prive.a_permission(restaurant_id, ''catalogue.modifier'')))', nom_table || '_suppression', nom_table);
    execute format('revoke all on public.%I from anon, authenticated', nom_table);
    execute format('grant select, insert, delete on public.%I to authenticated', nom_table);
    execute format('grant select, insert, update, delete on public.%I to service_role', nom_table);
  end loop;
end;
$$;

-- Le restaurant et le parent d'une ligne ne changent jamais : seules les autres colonnes se modifient.
grant update (nom, prix, position, actif) on public.variantes_produits to authenticated;
grant update (type, titre, description, obligatoire, choix_min, choix_max, position)
  on public.etapes_composition to authenticated;
grant update (nom, prix_supplement, quantite_max, produit_lie_id, ingredient_id, position, actif)
  on public.choix_composition to authenticated;
grant update (nom, actif) on public.ingredients to authenticated;
grant update (nom, contenu) on public.configurations_produits to authenticated;

-- -----------------------------------------------------------------------------
-- Étapes : ajout en fin de liste (15 au maximum) et déplacement
-- -----------------------------------------------------------------------------
create or replace function public.ajouter_etape(produit uuid, type_etape public.type_etape, titre_etape text,
  description_etape text, est_obligatoire boolean, minimum integer, maximum integer)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  restaurant uuid;
  suivante integer;
  etape uuid;
begin
  select p.restaurant_id into restaurant from public.produits p where p.id = produit and p.archive_le is null;
  if restaurant is null then
    raise exception 'Produit introuvable' using errcode = 'P0002';
  end if;
  select coalesce(max(e.position), 0) + 1 into suivante from public.etapes_composition e where e.produit_id = produit;
  if suivante > 15 then
    raise exception 'Un produit a 15 étapes au maximum' using errcode = 'P0001';
  end if;
  insert into public.etapes_composition (restaurant_id, produit_id, type, titre, description, obligatoire,
    choix_min, choix_max, position)
  values (restaurant, produit, type_etape, btrim(titre_etape), nullif(btrim(description_etape), ''),
    est_obligatoire, greatest(minimum, case when est_obligatoire then 1 else 0 end), maximum, suivante)
  returning id into etape;
  return etape;
end;
$$;

create or replace function public.deplacer_etape(etape uuid, sens integer)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  courante public.etapes_composition%rowtype;
  voisine public.etapes_composition%rowtype;
begin
  select * into courante from public.etapes_composition where id = etape;
  if courante.id is null then
    raise exception 'Étape introuvable' using errcode = 'P0002';
  end if;
  select * into voisine from public.etapes_composition
  where produit_id = courante.produit_id and position = courante.position + sign(sens)::integer;
  if voisine.id is null then
    return;
  end if;
  update public.etapes_composition set position = voisine.position where id = courante.id;
  update public.etapes_composition set position = courante.position where id = voisine.id;
end;
$$;

-- Après une suppression, les positions restent continues (1, 2, 3…).
create or replace function prive.renumeroter_etapes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.etapes_composition e set position = r.rang
  from (select id, row_number() over (order by position) as rang
        from public.etapes_composition where produit_id = old.produit_id) r
  where e.id = r.id and e.position <> r.rang;
  return null;
end;
$$;

create trigger etapes_renumerotation after delete on public.etapes_composition
  for each row execute function prive.renumeroter_etapes();

-- -----------------------------------------------------------------------------
-- Copie des étapes d'un produit vers un autre (duplication et modèles, R5.8)
-- -----------------------------------------------------------------------------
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
        'produit_lie_id', c.produit_lie_id, 'ingredient_id', c.ingredient_id, 'actif', c.actif)
        order by c.position, c.cree_le), '[]'::jsonb)
      from public.choix_composition c where c.etape_id = e.id)
  ) order by e.position), '[]'::jsonb)
  from public.etapes_composition e where e.produit_id = produit;
$$;

create or replace function prive.copier_etapes(contenu jsonb, produit uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  restaurant uuid;
  depart integer;
  etape jsonb;
  choix jsonb;
  rang integer := 0;
  rang_choix integer;
  nouvelle uuid;
begin
  select p.restaurant_id into restaurant from public.produits p where p.id = produit;
  select coalesce(max(position), 0) into depart from public.etapes_composition where produit_id = produit;
  if depart + jsonb_array_length(contenu) > 15 then
    raise exception 'Un produit a 15 étapes au maximum' using errcode = 'P0001';
  end if;
  for etape in select * from jsonb_array_elements(contenu) loop
    rang := rang + 1;
    insert into public.etapes_composition (restaurant_id, produit_id, type, titre, description, obligatoire,
      choix_min, choix_max, position)
    values (restaurant, produit, (etape ->> 'type')::public.type_etape, etape ->> 'titre', etape ->> 'description',
      (etape ->> 'obligatoire')::boolean, (etape ->> 'choix_min')::integer, (etape ->> 'choix_max')::integer,
      depart + rang)
    returning id into nouvelle;
    rang_choix := 0;
    for choix in select * from jsonb_array_elements(etape -> 'choix') loop
      rang_choix := rang_choix + 1;
      -- Un produit lié ou un ingrédient qui n'existe plus est simplement ignoré.
      insert into public.choix_composition (restaurant_id, etape_id, nom, prix_supplement, quantite_max,
        produit_lie_id, ingredient_id, position, actif)
      values (restaurant, nouvelle, choix ->> 'nom', (choix ->> 'prix_supplement')::integer,
        (choix ->> 'quantite_max')::integer,
        (select id from public.produits where id = (choix ->> 'produit_lie_id')::uuid and restaurant_id = restaurant),
        (select id from public.ingredients where id = (choix ->> 'ingredient_id')::uuid and restaurant_id = restaurant),
        rang_choix, coalesce((choix ->> 'actif')::boolean, true));
    end loop;
  end loop;
end;
$$;

revoke execute on function prive.contenu_etapes(uuid) from public;
revoke execute on function prive.copier_etapes(jsonb, uuid) from public;
grant execute on function prive.contenu_etapes(uuid) to authenticated;
grant execute on function prive.copier_etapes(jsonb, uuid) to authenticated;

-- Enregistre les étapes d'un produit comme modèle réutilisable.
create or replace function public.creer_modele_depuis_produit(produit uuid, nom_modele text)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  restaurant uuid;
  modele uuid;
begin
  select p.restaurant_id into restaurant from public.produits p where p.id = produit;
  if restaurant is null or not prive.a_permission(restaurant, 'catalogue.modifier') then
    raise exception 'Produit introuvable' using errcode = 'P0002';
  end if;
  insert into public.configurations_produits (restaurant_id, nom, contenu)
  values (restaurant, btrim(nom_modele), prive.contenu_etapes(produit))
  returning id into modele;
  return modele;
end;
$$;

-- Applique un modèle à des produits : les étapes sont copiées à la suite des leurs.
create or replace function public.appliquer_modele(modele uuid, produits uuid[])
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  le_modele public.configurations_produits%rowtype;
  cible uuid;
  nombre integer := 0;
begin
  select * into le_modele from public.configurations_produits where id = modele;
  if le_modele.id is null or not prive.a_permission(le_modele.restaurant_id, 'catalogue.modifier') then
    raise exception 'Modèle introuvable' using errcode = 'P0002';
  end if;
  foreach cible in array produits loop
    if exists (select 1 from public.produits where id = cible and restaurant_id = le_modele.restaurant_id
               and archive_le is null) then
      perform prive.copier_etapes(le_modele.contenu, cible);
      nombre := nombre + 1;
    end if;
  end loop;
  return nombre;
end;
$$;

-- Duplication complète : produit, variantes, étapes, choix et ingrédients (R5.8).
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

  insert into public.variantes_produits (restaurant_id, produit_id, nom, prix, position, actif)
  select restaurant_id, copie, nom, prix, position, actif from public.variantes_produits where produit_id = produit;
  insert into public.ingredients_produits (restaurant_id, produit_id, ingredient_id)
  select restaurant_id, copie, ingredient_id from public.ingredients_produits where produit_id = produit;
  perform prive.copier_etapes(prive.contenu_etapes(produit), copie);
  return copie;
end;
$$;

revoke execute on function public.ajouter_etape(uuid, public.type_etape, text, text, boolean, integer, integer) from public, anon;
revoke execute on function public.deplacer_etape(uuid, integer) from public, anon;
revoke execute on function public.creer_modele_depuis_produit(uuid, text) from public, anon;
revoke execute on function public.appliquer_modele(uuid, uuid[]) from public, anon;
grant execute on function public.ajouter_etape(uuid, public.type_etape, text, text, boolean, integer, integer) to authenticated;
grant execute on function public.deplacer_etape(uuid, integer) to authenticated;
grant execute on function public.creer_modele_depuis_produit(uuid, text) to authenticated;
grant execute on function public.appliquer_modele(uuid, uuid[]) to authenticated;

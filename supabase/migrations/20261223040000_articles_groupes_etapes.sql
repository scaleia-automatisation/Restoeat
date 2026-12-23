-- =============================================================================
-- Personnalisation des produits : articles avec photo, groupes d'articles et prix par ligne.
-- Règles R5.5, R5.6, R5.10 à R5.12 (docs/BUSINESS_RULES.md).
-- Un « article » (pain noir, poulet…) est une ligne de public.ingredients : sa rupture rend déjà
-- indisponibles les choix qui l'utilisent. Un groupe (« Viandes ») réunit des articles ; l'ajouter à une
-- étape crée un choix par article, configuré ensuite librement pour ce produit.
-- Tout est additif : les choix existants gardent leur calcul (prix_supplement × quantité).
-- =============================================================================

alter table public.ingredients add column image_chemin text
  check (image_chemin is null or image_chemin like restaurant_id::text || '/%');
grant update (image_chemin) on public.ingredients to authenticated;

-- -----------------------------------------------------------------------------
-- Groupes d'articles
-- -----------------------------------------------------------------------------
create table public.groupes_articles (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  nom text not null check (char_length(btrim(nom)) between 1 and 80),
  cree_le timestamptz not null default now(),
  unique (restaurant_id, id)
);
create unique index groupes_articles_nom on public.groupes_articles (restaurant_id, lower(nom));

create table public.articles_groupes (
  restaurant_id uuid not null,
  groupe_id uuid not null,
  ingredient_id uuid not null,
  cree_le timestamptz not null default clock_timestamp(),
  primary key (groupe_id, ingredient_id),
  foreign key (restaurant_id, groupe_id) references public.groupes_articles (restaurant_id, id) on delete cascade,
  foreign key (restaurant_id, ingredient_id) references public.ingredients (restaurant_id, id) on delete cascade
);
create index articles_groupes_ingredient on public.articles_groupes (ingredient_id);

create trigger groupes_articles_formule before insert on public.groupes_articles
  for each row execute function prive.verifier_fonctionnalite_variantes();
create trigger articles_groupes_formule before insert on public.articles_groupes
  for each row execute function prive.verifier_fonctionnalite_variantes();

do $$
declare
  nom_table text;
begin
  foreach nom_table in array array['groupes_articles', 'articles_groupes'] loop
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
grant update (nom) on public.groupes_articles to authenticated;

-- -----------------------------------------------------------------------------
-- Prix d'une ligne d'étape : PRIX, QTE, NBRE SUP, PRIX SUP, QTE SUP
--   PRIX     = prix_supplement     prix de l'article choisi, pour la quantité incluse
--   QTE      = quantite_incluse    quantité servie quand l'article est choisi
--   NBRE SUP = quantite_max - quantite_incluse
--   PRIX SUP = prix_quantite_sup   prix de chaque unité facturée en plus
--   QTE SUP  = seuil_supplement    quantité totale à partir de laquelle PRIX SUP s'ajoute
-- prix_quantite_sup null : ancien calcul, prix_supplement × quantité.
-- -----------------------------------------------------------------------------
alter table public.choix_composition
  add column groupe_id uuid,
  add column quantite_incluse integer not null default 1 check (quantite_incluse between 1 and 20),
  add column prix_quantite_sup integer check (prix_quantite_sup between 0 and 1000000000),
  add column seuil_supplement integer check (seuil_supplement between 2 and 99),
  add constraint choix_quantites_coherentes check (quantite_incluse <= quantite_max),
  add constraint choix_supplement_complet check ((prix_quantite_sup is null) = (seuil_supplement is null)),
  add constraint choix_seuil_apres_quantite check (seuil_supplement > quantite_incluse),
  add constraint choix_ancien_calcul check (prix_quantite_sup is not null or quantite_incluse = 1),
  add foreign key (restaurant_id, groupe_id) references public.groupes_articles (restaurant_id, id)
    on delete set null (groupe_id);
create index choix_groupe on public.choix_composition (groupe_id) where groupe_id is not null;
create index choix_ingredient on public.choix_composition (ingredient_id) where ingredient_id is not null;
grant update (groupe_id, quantite_incluse, prix_quantite_sup, seuil_supplement)
  on public.choix_composition to authenticated;

-- Montant réellement ajouté au prix du produit ; null pour les commandes d'avant cette migration.
alter table public.options_lignes_commande add column montant integer check (montant >= 0);

create or replace function prive.prix_choix(prix integer, prix_sup integer, seuil integer, quantite integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case when prix_sup is null then prix * quantite
    else prix + prix_sup * greatest(0, quantite - seuil + 1) end;
$$;
revoke execute on function prive.prix_choix(integer, integer, integer, integer) from public;

-- Photo d'un choix : celle de l'article, sinon celle du produit du menu.
create or replace function prive.image_choix(ingredient uuid, produit_lie uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select i.image_chemin from public.ingredients i where i.id = ingredient),
    (select p.image_chemin from public.produits p where p.id = produit_lie));
$$;
revoke execute on function prive.image_choix(uuid, uuid) from public;

-- Renommer un article le renomme partout où il est proposé sous ce nom.
create or replace function prive.renommer_choix_article()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.choix_composition set nom = new.nom
  where ingredient_id = new.id and restaurant_id = new.restaurant_id and nom = old.nom;
  return null;
end;
$$;
create trigger ingredients_renommage after update of nom on public.ingredients
  for each row when (old.nom is distinct from new.nom) execute function prive.renommer_choix_article();

-- -----------------------------------------------------------------------------
-- Configuration des étapes
-- -----------------------------------------------------------------------------
-- Ajoute des articles à une étape (ceux du groupe si « articles » est null). Un article déjà présent
-- n'est pas ajouté deux fois et garde ses prix. Renvoie le nombre d'articles ajoutés.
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
  join public.ingredients i on i.id = l.article and i.restaurant_id = restaurant
  where not exists (select 1 from public.choix_composition c where c.etape_id = etape and c.ingredient_id = i.id);
  get diagnostics nombre = row_count;
  return nombre;
end;
$$;

-- Enregistre en une fois toutes les lignes d'une étape.
-- lignes : [ { "id", "prix", "quantite", "nombre_sup", "prix_sup", "quantite_sup" } ]
create or replace function public.configurer_etape(etape uuid, lignes jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  ligne jsonb;
begin
  for ligne in select value from jsonb_array_elements(lignes) loop
    update public.choix_composition c set
      prix_supplement = (ligne ->> 'prix')::integer,
      quantite_incluse = (ligne ->> 'quantite')::integer,
      quantite_max = (ligne ->> 'quantite')::integer + (ligne ->> 'nombre_sup')::integer,
      prix_quantite_sup = (ligne ->> 'prix_sup')::integer,
      seuil_supplement = (ligne ->> 'quantite_sup')::integer
    where c.id = (ligne ->> 'id')::uuid and c.etape_id = etape;
    if not found then
      raise exception 'Un article de cette étape n''existe plus' using errcode = 'P0002';
    end if;
  end loop;
end;
$$;

-- Supprime un article : il quitte les groupes et les étapes ; l'historique des commandes ne change pas.
create or replace function public.supprimer_article(article uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  delete from public.choix_composition where ingredient_id = article;
  delete from public.ingredients where id = article;
  if not found then
    raise exception 'Article introuvable' using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function public.ajouter_articles_etape(uuid, uuid[], uuid) from public, anon;
revoke execute on function public.configurer_etape(uuid, jsonb) from public, anon;
revoke execute on function public.supprimer_article(uuid) from public, anon;
grant execute on function public.ajouter_articles_etape(uuid, uuid[], uuid) to authenticated;
grant execute on function public.configurer_etape(uuid, jsonb) to authenticated;
grant execute on function public.supprimer_article(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Duplication et modèles : les groupes et les prix par ligne sont copiés aussi (R5.8)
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
        'produit_lie_id', c.produit_lie_id, 'ingredient_id', c.ingredient_id, 'actif', c.actif,
        'groupe_id', c.groupe_id, 'quantite_incluse', c.quantite_incluse,
        'prix_quantite_sup', c.prix_quantite_sup, 'seuil_supplement', c.seuil_supplement)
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
      -- Un produit lié, un article ou un groupe qui n'existe plus est simplement ignoré.
      insert into public.choix_composition (restaurant_id, etape_id, nom, prix_supplement, quantite_max,
        produit_lie_id, ingredient_id, position, actif, groupe_id, quantite_incluse, prix_quantite_sup, seuil_supplement)
      values (restaurant, nouvelle, choix ->> 'nom', (choix ->> 'prix_supplement')::integer,
        (choix ->> 'quantite_max')::integer,
        (select id from public.produits where id = (choix ->> 'produit_lie_id')::uuid and restaurant_id = restaurant),
        (select id from public.ingredients where id = (choix ->> 'ingredient_id')::uuid and restaurant_id = restaurant),
        rang_choix, coalesce((choix ->> 'actif')::boolean, true),
        (select id from public.groupes_articles where id = (choix ->> 'groupe_id')::uuid and restaurant_id = restaurant),
        coalesce((choix ->> 'quantite_incluse')::integer, 1), (choix ->> 'prix_quantite_sup')::integer,
        (choix ->> 'seuil_supplement')::integer);
    end loop;
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Vitrine : photo et quantités de chaque choix
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- Commande : prix par ligne recalculé par le serveur (R5.6, R5.11)
-- Les suppléments d'un article ne comptent pas dans le minimum ni le maximum de l'étape.
-- -----------------------------------------------------------------------------
create or replace function prive.enregistrer_commande(restaurant uuid, contenu jsonb,
  origine public.origine_commande)
returns table (id uuid, numero integer, code_suivi text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  cle text := btrim(coalesce(contenu ->> 'cle', ''));
  mode_choisi public.mode_commande;
  programmee timestamptz := nullif(contenu ->> 'programmee_pour', '')::timestamptz;
  instant timestamptz;
  table_choisie uuid := nullif(contenu ->> 'table_id', '')::uuid;
  chevalet_choisi uuid := nullif(contenu ->> 'chevalet_id', '')::uuid;
  emplacement_lisible text;
  reglages record;
  client jsonb := coalesce(contenu -> 'client', 'null'::jsonb);
  prenom_saisi text;
  nom_saisi text;
  telephone_saisi text;
  client_trouve uuid;
  ligne jsonb;
  option_choisie jsonb;
  produit record;
  variante_id uuid;
  variante_nom text;
  variante_prix integer;
  choix record;
  etape record;
  indisponibles uuid[];
  quantite integer;
  quantite_option integer;
  montant_option integer;
  prix integer;
  tva integer;
  montant bigint;
  total_commande bigint := 0;
  total_tva_commande bigint := 0;
  vus uuid[];
  rang integer := 0;
  nouvelle_commande uuid;
  nouvelle_ligne uuid;
  attribue record;
  statut_initial public.statut_commande;
begin
  if char_length(cle) not between 8 and 100 then
    raise exception 'Identifiant de validation manquant' using errcode = '22023';
  end if;
  -- Les validations en ligne ont leur propre espace de clés.
  if origine <> 'caisse' then
    cle := 'web:' || cle;
  end if;

  -- Double clic ou renvoi réseau : on rend la commande déjà enregistrée (R8.7).
  return query select c.id, c.numero, c.code_suivi from public.commandes c
    where c.restaurant_id = restaurant and c.cle_idempotence = cle;
  if found then
    return;
  end if;

  begin
    mode_choisi := (contenu ->> 'mode')::public.mode_commande;
  exception when invalid_text_representation then
    raise exception 'Mode de commande inconnu' using errcode = '22023';
  end;
  if mode_choisi is null or not exists (select 1 from public.modes_commande m
      where m.restaurant_id = restaurant and m.mode = mode_choisi and m.actif) then
    raise exception 'Ce mode de commande n''est pas activé' using errcode = '22023';
  end if;

  select p.politique_preparation, p.commandes_programmees_actives, p.delai_max_programmation_jours
  into reglages from public.parametres_restaurants p where p.restaurant_id = restaurant;

  -- Commande programmée (R8.2).
  if programmee is not null then
    if not coalesce(reglages.commandes_programmees_actives, false) then
      raise exception 'Les commandes programmées ne sont pas activées' using errcode = '22023';
    end if;
    if programmee <= now() or programmee > now() + make_interval(days => reglages.delai_max_programmation_jours) then
      raise exception 'Heure de programmation invalide' using errcode = '22023';
    end if;
  end if;
  instant := coalesce(programmee, now());

  -- Table ou chevalet : sur place seulement (R13.2), en Premium.
  if table_choisie is not null or chevalet_choisi is not null then
    if mode_choisi <> 'sur_place' then
      raise exception 'La table ou le chevalet ne concerne que le sur place' using errcode = '22023';
    end if;
    if not prive.fonctionnalite_active(restaurant, 'tables_chevalets') then
      raise exception 'Les tables et chevalets sont réservés à la formule Premium' using errcode = '42501';
    end if;
  end if;
  if table_choisie is not null then
    select t.nom into emplacement_lisible from public.tables_restaurant t
    where t.id = table_choisie and t.restaurant_id = restaurant and t.actif;
    if emplacement_lisible is null then
      raise exception 'Table inconnue' using errcode = '22023';
    end if;
    emplacement_lisible := 'Table ' || emplacement_lisible;
  end if;
  if chevalet_choisi is not null then
    select coalesce(emplacement_lisible || ' · ', '') || 'Chevalet ' || ch.numero into emplacement_lisible
    from public.chevalets ch where ch.id = chevalet_choisi and ch.restaurant_id = restaurant and ch.actif;
    if not found then
      raise exception 'Chevalet inconnu' using errcode = '22023';
    end if;
  end if;

  -- Client : retrouvé par son téléphone, sinon créé.
  if jsonb_typeof(client) = 'object' then
    prenom_saisi := nullif(btrim(client ->> 'prenom'), '');
    nom_saisi := nullif(btrim(client ->> 'nom'), '');
    telephone_saisi := nullif(regexp_replace(coalesce(client ->> 'telephone', ''), '\s+', ' ', 'g'), '');
    telephone_saisi := btrim(telephone_saisi);
    if telephone_saisi is not null then
      if telephone_saisi !~ '^\+?[0-9 ]{6,20}$' then
        raise exception 'Numéro de téléphone invalide' using errcode = '22023';
      end if;
      insert into public.clients as cl (restaurant_id, prenom, nom, telephone)
      values (restaurant, prenom_saisi, nom_saisi, telephone_saisi)
      on conflict (restaurant_id, telephone) where telephone is not null
      do update set prenom = case when origine = 'caisse' then coalesce(excluded.prenom, cl.prenom)
                                  else coalesce(cl.prenom, excluded.prenom) end,
                    nom = case when origine = 'caisse' then coalesce(excluded.nom, cl.nom)
                               else coalesce(cl.nom, excluded.nom) end
      returning cl.id, case when origine = 'caisse' then cl.prenom else prenom_saisi end,
        case when origine = 'caisse' then cl.nom else nom_saisi end
      into client_trouve, prenom_saisi, nom_saisi;
    end if;
  end if;

  if jsonb_typeof(contenu -> 'lignes') <> 'array'
     or jsonb_array_length(contenu -> 'lignes') not between 1 and 100 then
    raise exception 'La commande est vide' using errcode = '22023';
  end if;

  select coalesce(array_agg(e.cible_id), '{}') into indisponibles
  from prive.elements_indisponibles(restaurant, instant) e;

  statut_initial := case
    when programmee is not null then 'en_attente'
    when reglages.politique_preparation = 'immediate' then 'nouvelle'
    else 'en_attente' end;

  begin
    select * into attribue from prive.prochain_numero_commande(restaurant, now());
    insert into public.commandes (restaurant_id, numero, jour_service, mode, origine, programmee_pour, statut,
      client_id, prenom_client, nom_client, telephone_client, table_id, chevalet_id, emplacement,
      total, total_tva, instructions, cle_idempotence, cree_par)
    values (restaurant, attribue.numero, attribue.jour, mode_choisi, origine, programmee, statut_initial,
      client_trouve, prenom_saisi, nom_saisi, telephone_saisi, table_choisie, chevalet_choisi, emplacement_lisible,
      0, 0, nullif(left(btrim(coalesce(contenu ->> 'instructions', '')), 500), ''), cle, auth.uid())
    returning commandes.id into nouvelle_commande;
  exception when unique_violation then
    -- Même validation reçue deux fois en même temps : la première l'emporte.
    return query select c.id, c.numero, c.code_suivi from public.commandes c
      where c.restaurant_id = restaurant and c.cle_idempotence = cle;
    return;
  end;

  for ligne in select value from jsonb_array_elements(contenu -> 'lignes') loop
    rang := rang + 1;
    quantite := coalesce((ligne ->> 'quantite')::integer, 0);
    if quantite not between 1 and 99 then
      raise exception 'Quantité invalide' using errcode = '22023';
    end if;
    select p.id, p.nom, p.prix, p.categorie_id, p.tva_sur_place_pdm, p.tva_emporter_pdm into produit
    from public.produits p
    where p.id = nullif(ligne ->> 'produit_id', '')::uuid and p.restaurant_id = restaurant
      and p.actif and p.archive_le is null and (origine = 'caisse' or p.visible_marketplace);
    if produit.id is null then
      raise exception 'Un produit n''est plus à la carte' using errcode = '22023';
    end if;
    if produit.id = any(indisponibles) then
      raise exception 'Indisponible : %', produit.nom using errcode = '22023';
    end if;

    variante_id := null;
    variante_nom := null;
    variante_prix := null;
    if nullif(ligne ->> 'variante_id', '') is not null then
      select v.id, v.nom, v.prix into variante_id, variante_nom, variante_prix from public.variantes_produits v
      where v.id = (ligne ->> 'variante_id')::uuid and v.produit_id = produit.id and v.actif;
      if variante_id is null then
        raise exception 'Variante inconnue pour %', produit.nom using errcode = '22023';
      end if;
      if variante_id = any(indisponibles) then
        raise exception 'Indisponible : % (%)', produit.nom, variante_nom using errcode = '22023';
      end if;
    end if;

    prix := coalesce(variante_prix, produit.prix);
    tva := case when mode_choisi = 'sur_place' then produit.tva_sur_place_pdm else produit.tva_emporter_pdm end;

    insert into public.lignes_commande (restaurant_id, commande_id, produit_id, variante_id, categorie_id,
      nom_produit, nom_variante, prix_unitaire, tva_pdm, quantite, instructions, position)
    values (restaurant, nouvelle_commande, produit.id, variante_id, produit.categorie_id,
      produit.nom, variante_nom, prix, tva, quantite,
      nullif(left(btrim(coalesce(ligne ->> 'instructions', '')), 200), ''), rang)
    returning lignes_commande.id into nouvelle_ligne;

    -- Choix de composition : connus, disponibles, quantités et bornes par étape (R5.5, R5.6).
    vus := '{}';
    for option_choisie in select value from jsonb_array_elements(coalesce(ligne -> 'options', '[]'::jsonb)) loop
      quantite_option := coalesce((option_choisie ->> 'quantite')::integer, 1);
      select c.id, c.nom, c.prix_supplement, c.quantite_max, c.produit_lie_id, c.quantite_incluse,
        c.prix_quantite_sup, c.seuil_supplement, e.titre into choix
      from public.choix_composition c join public.etapes_composition e on e.id = c.etape_id
      where c.id = nullif(option_choisie ->> 'choix_id', '')::uuid and e.produit_id = produit.id and c.actif;
      if choix.id is null then
        raise exception 'Un choix n''existe plus pour %', produit.nom using errcode = '22023';
      end if;
      if choix.id = any(vus) then
        raise exception 'Choix en double pour %', produit.nom using errcode = '22023';
      end if;
      vus := vus || choix.id;
      if choix.id = any(indisponibles) then
        raise exception 'Indisponible : % (%)', choix.nom, produit.nom using errcode = '22023';
      end if;
      if quantite_option < choix.quantite_incluse then
        raise exception '« % » : % au minimum', choix.nom, choix.quantite_incluse using errcode = '22023';
      end if;
      if quantite_option > choix.quantite_max then
        raise exception '« % » : % au maximum', choix.nom, choix.quantite_max using errcode = '22023';
      end if;
      montant_option := prive.prix_choix(choix.prix_supplement, choix.prix_quantite_sup, choix.seuil_supplement,
        quantite_option);
      prix := prix + montant_option;
      insert into public.options_lignes_commande (restaurant_id, ligne_id, etape_titre, choix_id, produit_lie_id,
        nom_choix, prix_supplement, quantite, montant)
      values (restaurant, nouvelle_ligne, choix.titre, choix.id, choix.produit_lie_id, choix.nom,
        choix.prix_supplement, quantite_option, montant_option);
    end loop;

    for etape in
      select e.titre, greatest(e.choix_min, case when e.obligatoire then 1 else 0 end) as minimum, e.choix_max,
        coalesce((select sum(case when c.prix_quantite_sup is null then o.quantite else 1 end)
                  from public.options_lignes_commande o
                  join public.choix_composition c on c.id = o.choix_id
                  where o.ligne_id = nouvelle_ligne and c.etape_id = e.id), 0) as total
      from public.etapes_composition e where e.produit_id = produit.id
    loop
      if etape.total < etape.minimum then
        if etape.minimum = 1 then
          raise exception '« % » : faites un choix pour %', etape.titre, produit.nom using errcode = '22023';
        end if;
        raise exception '« % » : % choix au minimum pour %', etape.titre, etape.minimum, produit.nom
          using errcode = '22023';
      end if;
      if etape.choix_max is not null and etape.total > etape.choix_max then
        raise exception '« % » : % choix au maximum', etape.titre, etape.choix_max using errcode = '22023';
      end if;
    end loop;

    update public.lignes_commande set prix_unitaire = prix where lignes_commande.id = nouvelle_ligne;
    montant := prix::bigint * quantite;
    total_commande := total_commande + montant;
    -- Prix TTC : la TVA est comprise dans le prix (R5.4).
    total_tva_commande := total_tva_commande + round(montant * tva / (10000.0 + tva));
  end loop;

  if total_commande > 1000000000000 then
    raise exception 'Montant trop élevé' using errcode = '22023';
  end if;
  update public.commandes set total = total_commande, total_tva = total_tva_commande
  where commandes.id = nouvelle_commande;
  insert into public.historique_commandes (restaurant_id, commande_id, evenement, nouveau)
  values (restaurant, nouvelle_commande, 'creation', statut_initial::text);

  return query select c.id, c.numero, c.code_suivi from public.commandes c where c.id = nouvelle_commande;
end;
$$;

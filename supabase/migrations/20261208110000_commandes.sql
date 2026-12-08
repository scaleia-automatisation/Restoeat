-- =============================================================================
-- Bloc B10 : prise de commande, clients, statuts, annulation, journée en cours.
-- Règles R8.1 à R8.9, R13.2, R13.4 (docs/BUSINESS_RULES.md).
-- Les commandes ne s'écrivent que par les fonctions ci-dessous : le serveur
-- recalcule toujours les prix et vérifie la disponibilité (jamais le navigateur).
-- =============================================================================

create type public.statut_commande as enum (
  'en_attente', 'nouvelle', 'en_preparation', 'prete', 'servie', 'recuperee', 'annulee');
create type public.statut_paiement as enum ('non_payee', 'partiellement_payee', 'payee', 'remboursee');
create type public.origine_commande as enum ('caisse', 'marketplace', 'qr_code');
create type public.statut_ligne as enum ('en_attente', 'en_preparation', 'prete', 'annulee');

-- -----------------------------------------------------------------------------
-- Clients (propres à chaque restaurant)
-- -----------------------------------------------------------------------------
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  utilisateur_id uuid references public.utilisateurs (id) on delete set null,
  prenom text check (char_length(prenom) <= 60),
  nom text check (char_length(nom) <= 60),
  telephone text check (telephone ~ '^\+?[0-9 ]{6,20}$'),
  email text check (char_length(email) <= 254),
  preferences text check (char_length(preferences) <= 500),
  consentement_marketing boolean not null default false,
  consentement_le timestamptz,
  cree_le timestamptz not null default now(),
  unique (restaurant_id, id)
);
create unique index clients_telephone on public.clients (restaurant_id, telephone) where telephone is not null;

-- -----------------------------------------------------------------------------
-- Commandes
-- -----------------------------------------------------------------------------
create table public.commandes (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  numero integer not null check (numero > 0),
  jour_service date not null,
  mode public.mode_commande not null,
  origine public.origine_commande not null default 'caisse',
  programmee_pour timestamptz,
  statut public.statut_commande not null,
  statut_paiement public.statut_paiement not null default 'non_payee',
  client_id uuid,
  prenom_client text check (char_length(prenom_client) <= 60),
  nom_client text check (char_length(nom_client) <= 60),
  telephone_client text check (char_length(telephone_client) <= 20),
  table_id uuid,
  chevalet_id uuid,
  -- Copie lisible (« T1 », « Chevalet 12 »), gardée même si la table est supprimée.
  emplacement text check (char_length(emplacement) <= 60),
  total integer not null check (total >= 0),
  total_tva integer not null check (total_tva >= 0),
  remise integer not null default 0 check (remise >= 0),
  montant_paye integer not null default 0,
  temps_estime_minutes integer check (temps_estime_minutes between 0 and 1440),
  instructions text check (char_length(instructions) <= 500),
  code_suivi text not null unique default prive.nouveau_jeton_qr(),
  cle_idempotence text not null check (char_length(cle_idempotence) between 8 and 100),
  test boolean not null default false,
  cree_par uuid references public.utilisateurs (id) on delete set null,
  cree_le timestamptz not null default now(),
  validee_le timestamptz not null default now(),
  prete_le timestamptz,
  terminee_le timestamptz,
  annulee_le timestamptz,
  motif_annulation text check (char_length(motif_annulation) <= 200),
  unique (restaurant_id, id),
  unique (restaurant_id, jour_service, numero),
  unique (restaurant_id, cle_idempotence),
  foreign key (restaurant_id, client_id) references public.clients (restaurant_id, id) on delete set null (client_id),
  foreign key (restaurant_id, table_id) references public.tables_restaurant (restaurant_id, id) on delete set null (table_id),
  foreign key (restaurant_id, chevalet_id) references public.chevalets (restaurant_id, id) on delete set null (chevalet_id),
  check (mode = 'sur_place' or (table_id is null and chevalet_id is null)),
  check ((statut = 'annulee') = (annulee_le is not null))
);
create index commandes_jour on public.commandes (restaurant_id, jour_service, numero);
create index commandes_en_cours on public.commandes (restaurant_id, statut)
  where statut not in ('servie', 'recuperee', 'annulee');

create table public.lignes_commande (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  commande_id uuid not null,
  produit_id uuid references public.produits (id) on delete set null,
  variante_id uuid references public.variantes_produits (id) on delete set null,
  categorie_id uuid references public.categories (id) on delete set null,
  nom_produit text not null,
  nom_variante text,
  prix_unitaire integer not null check (prix_unitaire >= 0),
  tva_pdm integer not null check (tva_pdm between 0 and 10000),
  quantite integer not null check (quantite between 1 and 99),
  instructions text check (char_length(instructions) <= 200),
  statut public.statut_ligne not null default 'en_attente',
  position integer not null,
  unique (restaurant_id, id),
  foreign key (restaurant_id, commande_id) references public.commandes (restaurant_id, id) on delete cascade
);
create index lignes_commande_commande on public.lignes_commande (commande_id, position);

create table public.options_lignes_commande (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  ligne_id uuid not null,
  etape_titre text not null,
  choix_id uuid references public.choix_composition (id) on delete set null,
  produit_lie_id uuid references public.produits (id) on delete set null,
  nom_choix text not null,
  prix_supplement integer not null check (prix_supplement >= 0),
  quantite integer not null check (quantite between 1 and 20),
  foreign key (restaurant_id, ligne_id) references public.lignes_commande (restaurant_id, id) on delete cascade
);
create index options_lignes_ligne on public.options_lignes_commande (ligne_id);

create table public.historique_commandes (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  commande_id uuid not null,
  evenement text not null,
  ancien text,
  nouveau text,
  par uuid references public.utilisateurs (id) on delete set null default auth.uid(),
  le timestamptz not null default now(),
  foreign key (restaurant_id, commande_id) references public.commandes (restaurant_id, id) on delete cascade
);
create index historique_commandes_commande on public.historique_commandes (commande_id, le);

-- -----------------------------------------------------------------------------
-- Droits : lecture pour l'équipe, écriture uniquement par les fonctions.
-- -----------------------------------------------------------------------------
alter table public.clients enable row level security;
alter table public.commandes enable row level security;
alter table public.lignes_commande enable row level security;
alter table public.options_lignes_commande enable row level security;
alter table public.historique_commandes enable row level security;

create policy clients_lecture on public.clients for select to authenticated
  using ((select prive.a_permission(restaurant_id, 'clients.gerer'))
      or (select prive.a_permission(restaurant_id, 'commandes.creer')));
create policy commandes_lecture on public.commandes for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
create policy lignes_commande_lecture on public.lignes_commande for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
create policy options_lignes_lecture on public.options_lignes_commande for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
create policy historique_commandes_lecture on public.historique_commandes for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));

revoke all on public.clients, public.commandes, public.lignes_commande, public.options_lignes_commande,
  public.historique_commandes from anon, authenticated;
grant select on public.clients, public.commandes, public.lignes_commande, public.options_lignes_commande,
  public.historique_commandes to authenticated;
grant select, insert, update, delete on public.clients, public.commandes, public.lignes_commande,
  public.options_lignes_commande, public.historique_commandes to service_role;

-- -----------------------------------------------------------------------------
-- Création d'une commande (R8.1, R8.2, R8.5, R8.7)
-- contenu : {
--   "cle": identifiant unique de la validation (protège du double clic),
--   "mode": "sur_place" | "emporter" | "click_collect" | "livraison",
--   "programmee_pour": instant ou null, "table_id", "chevalet_id": uuid ou null,
--   "client": { "prenom", "nom", "telephone" } ou null, "instructions": texte,
--   "lignes": [ { "produit_id", "variante_id", "quantite", "instructions",
--                 "options": [ { "choix_id", "quantite" } ] } ]
-- }
-- -----------------------------------------------------------------------------
create or replace function public.creer_commande(restaurant uuid, contenu jsonb)
returns table (id uuid, numero integer)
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
  if not prive.a_permission(restaurant, 'commandes.creer') then
    raise exception 'Vous n''avez pas le droit de prendre des commandes' using errcode = '42501';
  end if;
  if char_length(cle) not between 8 and 100 then
    raise exception 'Identifiant de validation manquant' using errcode = '22023';
  end if;

  -- Double clic ou renvoi réseau : on rend la commande déjà enregistrée (R8.7).
  return query select c.id, c.numero from public.commandes c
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
      do update set prenom = coalesce(excluded.prenom, cl.prenom), nom = coalesce(excluded.nom, cl.nom)
      returning cl.id, cl.prenom, cl.nom into client_trouve, prenom_saisi, nom_saisi;
    end if;
  end if;

  if jsonb_typeof(contenu -> 'lignes') <> 'array'
     or jsonb_array_length(contenu -> 'lignes') not between 1 and 100 then
    raise exception 'La commande est vide' using errcode = '22023';
  end if;

  select coalesce(array_agg(e.cible_id), '{}') into indisponibles
  from public.elements_indisponibles(restaurant, instant) e;

  statut_initial := case
    when programmee is not null then 'en_attente'
    when reglages.politique_preparation = 'immediate' then 'nouvelle'
    else 'en_attente' end;

  begin
    select * into attribue from prive.prochain_numero_commande(restaurant, now());
    insert into public.commandes (restaurant_id, numero, jour_service, mode, programmee_pour, statut,
      client_id, prenom_client, nom_client, telephone_client, table_id, chevalet_id, emplacement,
      total, total_tva, instructions, cle_idempotence, cree_par)
    values (restaurant, attribue.numero, attribue.jour, mode_choisi, programmee, statut_initial,
      client_trouve, prenom_saisi, nom_saisi, telephone_saisi, table_choisie, chevalet_choisi, emplacement_lisible,
      0, 0, nullif(left(btrim(coalesce(contenu ->> 'instructions', '')), 500), ''), cle, auth.uid())
    returning commandes.id into nouvelle_commande;
  exception when unique_violation then
    -- Même validation reçue deux fois en même temps : la première l'emporte.
    return query select c.id, c.numero from public.commandes c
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
      and p.actif and p.archive_le is null;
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
      select c.id, c.nom, c.prix_supplement, c.quantite_max, c.produit_lie_id, e.titre into choix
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
      if quantite_option not between 1 and choix.quantite_max then
        raise exception '« % » : % au maximum', choix.nom, choix.quantite_max using errcode = '22023';
      end if;
      prix := prix + choix.prix_supplement * quantite_option;
      insert into public.options_lignes_commande (restaurant_id, ligne_id, etape_titre, choix_id, produit_lie_id,
        nom_choix, prix_supplement, quantite)
      values (restaurant, nouvelle_ligne, choix.titre, choix.id, choix.produit_lie_id, choix.nom,
        choix.prix_supplement, quantite_option);
    end loop;

    for etape in
      select e.titre, greatest(e.choix_min, case when e.obligatoire then 1 else 0 end) as minimum, e.choix_max,
        coalesce((select sum(o.quantite) from public.options_lignes_commande o
                  join public.choix_composition c on c.id = o.choix_id
                  where o.ligne_id = nouvelle_ligne and c.etape_id = e.id), 0) as total
      from public.etapes_composition e where e.produit_id = produit.id
    loop
      if etape.total < etape.minimum then
        raise exception '« % » : faites un choix pour %', etape.titre, produit.nom using errcode = '22023';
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

  return query select nouvelle_commande, attribue.numero;
end;
$$;

-- -----------------------------------------------------------------------------
-- Statuts (R8.3) : on avance seulement ; « Servie » pour le sur place,
-- « Récupérée » pour les autres modes.
-- -----------------------------------------------------------------------------
create or replace function prive.rang_statut(statut public.statut_commande)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case statut
    when 'en_attente' then 0 when 'nouvelle' then 1 when 'en_preparation' then 2
    when 'prete' then 3 else 4 end;
$$;

create or replace function public.changer_statut_commande(commande uuid, nouveau public.statut_commande)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actuelle record;
begin
  select c.restaurant_id, c.statut, c.mode into actuelle from public.commandes c where c.id = commande for update;
  if actuelle.restaurant_id is null
     or not (prive.a_permission(actuelle.restaurant_id, 'commandes.creer')
             or prive.a_permission(actuelle.restaurant_id, 'preparation.valider')) then
    raise exception 'Commande introuvable' using errcode = 'P0002';
  end if;
  if actuelle.statut in ('servie', 'recuperee', 'annulee') then
    raise exception 'Cette commande est terminée' using errcode = '22023';
  end if;
  if nouveau = 'annulee' then
    raise exception 'Utilisez l''annulation, avec un motif' using errcode = '22023';
  end if;
  if (nouveau = 'servie' and actuelle.mode <> 'sur_place') or (nouveau = 'recuperee' and actuelle.mode = 'sur_place') then
    raise exception 'Statut impossible pour ce mode de commande' using errcode = '22023';
  end if;
  if prive.rang_statut(nouveau) <= prive.rang_statut(actuelle.statut) then
    raise exception 'Une commande ne revient pas en arrière' using errcode = '22023';
  end if;
  update public.commandes set statut = nouveau,
    prete_le = case when nouveau = 'prete' then now() else prete_le end,
    terminee_le = case when nouveau in ('servie', 'recuperee') then now() else terminee_le end
  where id = commande;
  update public.lignes_commande set statut = case
      when nouveau = 'en_preparation' then 'en_preparation'::public.statut_ligne
      when nouveau in ('prete', 'servie', 'recuperee') then 'prete'::public.statut_ligne
      else statut end
  where commande_id = commande and statut <> 'annulee';
  insert into public.historique_commandes (restaurant_id, commande_id, evenement, ancien, nouveau)
  values (actuelle.restaurant_id, commande, 'statut', actuelle.statut::text, nouveau::text);
end;
$$;

-- Annulation avant la fin, avec motif et permission (R8.3).
create or replace function public.annuler_commande(commande uuid, motif text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actuelle record;
begin
  select c.restaurant_id, c.statut into actuelle from public.commandes c where c.id = commande for update;
  if actuelle.restaurant_id is null or not prive.a_permission(actuelle.restaurant_id, 'commandes.creer') then
    raise exception 'Commande introuvable' using errcode = 'P0002';
  end if;
  if not prive.a_permission(actuelle.restaurant_id, 'commandes.annuler') then
    raise exception 'Vous n''avez pas le droit d''annuler une commande' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(motif, ''))) not between 3 and 200 then
    raise exception 'Indiquez le motif de l''annulation' using errcode = '22023';
  end if;
  if actuelle.statut in ('servie', 'recuperee', 'annulee') then
    raise exception 'Cette commande est terminée' using errcode = '22023';
  end if;
  update public.commandes set statut = 'annulee', annulee_le = now(), motif_annulation = btrim(motif)
  where id = commande;
  update public.lignes_commande set statut = 'annulee' where commande_id = commande;
  insert into public.historique_commandes (restaurant_id, commande_id, evenement, ancien, nouveau)
  values (actuelle.restaurant_id, commande, 'annulation', actuelle.statut::text, btrim(motif));
end;
$$;

-- -----------------------------------------------------------------------------
-- Plan de salle (R13.4) : une table est occupée tant qu'une commande n'est pas terminée.
-- -----------------------------------------------------------------------------
create or replace function public.etat_tables(restaurant uuid)
returns table (id uuid, nom text, places integer, zone text, occupee boolean)
language sql
stable
security invoker
set search_path = ''
as $$
  select t.id, t.nom, t.places, t.zone, exists (
      select 1 from public.commandes c
      where c.table_id = t.id and c.statut not in ('servie', 'recuperee', 'annulee'))
  from public.tables_restaurant t
  where t.restaurant_id = restaurant and t.actif
  order by t.zone nulls first, t.nom;
$$;

-- -----------------------------------------------------------------------------
-- Résumé de la journée de service (tableau de bord)
-- -----------------------------------------------------------------------------
create or replace function public.resume_journee(restaurant uuid, jour date default null)
returns table (commandes integer, chiffre_affaires bigint, panier_moyen bigint, en_cours integer,
  annulees integer, par_mode jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  journee date := coalesce(jour, public.jour_service(restaurant));
begin
  if not prive.a_permission(restaurant, 'tableau_de_bord.voir') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  return query
  with du_jour as (
    select c.* from public.commandes c
    where c.restaurant_id = restaurant and c.jour_service = journee and not c.test
  ),
  valides as (select * from du_jour where statut <> 'annulee')
  select (select count(*)::integer from valides),
    (select coalesce(sum(total), 0)::bigint from valides),
    (select coalesce(round(avg(total)), 0)::bigint from valides),
    (select count(*)::integer from valides where statut not in ('servie', 'recuperee')),
    (select count(*)::integer from du_jour where statut = 'annulee'),
    (select coalesce(jsonb_object_agg(m.mode, m.nombre), '{}'::jsonb)
       from (select v.mode, count(*) as nombre from valides v group by v.mode) m);
end;
$$;

revoke execute on function public.creer_commande(uuid, jsonb) from public, anon;
revoke execute on function public.changer_statut_commande(uuid, public.statut_commande) from public, anon;
revoke execute on function public.annuler_commande(uuid, text) from public, anon;
revoke execute on function public.resume_journee(uuid, date) from public, anon;
revoke execute on function prive.rang_statut(public.statut_commande) from public;
grant execute on function public.creer_commande(uuid, jsonb) to authenticated;
grant execute on function public.changer_statut_commande(uuid, public.statut_commande) to authenticated;
grant execute on function public.annuler_commande(uuid, text) to authenticated;
grant execute on function public.resume_journee(uuid, date) to authenticated;

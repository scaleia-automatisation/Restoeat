-- =============================================================================
-- Bloc B13 : postes de préparation, écrans, appareils, tâches par poste.
-- Règles R5.3, R11.1 à R11.11 (docs/BUSINESS_RULES.md) et SECURITY.md §3.3.
-- Les tâches ne s'écrivent que par les fonctions ci-dessous. Un écran appairé
-- se connecte avec un compte technique qui ne voit que ses tâches.
-- =============================================================================

create type public.type_ecran as enum ('toutes_commandes', 'preparation', 'comptoir', 'statut_client');
create type public.orientation_ecran as enum ('auto', 'paysage', 'portrait');
create type public.affichage_ecran as enum ('par_commande', 'par_produit');
create type public.statut_tache as enum ('en_attente', 'en_preparation', 'prete', 'annulee');
create type public.type_appareil as enum ('ecran', 'pont_impression');

-- -----------------------------------------------------------------------------
-- Postes de préparation (Premium) et affectation des produits (plusieurs postes possibles)
-- -----------------------------------------------------------------------------
create table public.postes_preparation (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  nom text not null check (char_length(btrim(nom)) between 1 and 40),
  couleur text not null default '#64748b' check (couleur ~ '^#[0-9a-fA-F]{6}$'),
  temps_preparation_minutes integer check (temps_preparation_minutes between 0 and 240),
  position integer not null default 0,
  actif boolean not null default true,
  cree_le timestamptz not null default now(),
  unique (restaurant_id, id),
  unique (restaurant_id, nom)
);

create table public.produits_postes (
  restaurant_id uuid not null,
  produit_id uuid not null,
  poste_id uuid not null,
  ordre integer not null default 0,
  primary key (produit_id, poste_id),
  foreign key (restaurant_id, produit_id) references public.produits (restaurant_id, id) on delete cascade,
  foreign key (restaurant_id, poste_id) references public.postes_preparation (restaurant_id, id) on delete cascade
);
create index produits_postes_poste on public.produits_postes (poste_id);

-- -----------------------------------------------------------------------------
-- Appareils (écrans, Print Bridge) et codes d'appairage
-- -----------------------------------------------------------------------------
create table public.appareils (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  type public.type_appareil not null,
  nom text not null check (char_length(nom) between 1 and 60),
  -- Compte technique créé à l'appairage (jamais un employé).
  utilisateur_id uuid unique references public.utilisateurs (id) on delete set null,
  cree_le timestamptz not null default now(),
  derniere_activite_le timestamptz,
  revoque_le timestamptz,
  unique (restaurant_id, id)
);

create table public.ecrans (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  nom text not null check (char_length(btrim(nom)) between 1 and 40),
  type public.type_ecran not null default 'toutes_commandes',
  orientation public.orientation_ecran not null default 'auto',
  affichage public.affichage_ecran not null default 'par_commande',
  -- Validé côté application par schemaParametresEcran (packages/shared).
  parametres jsonb not null default '{}' check (jsonb_typeof(parametres) = 'object'),
  actif boolean not null default true,
  appareil_id uuid references public.appareils (id) on delete set null,
  cree_le timestamptz not null default now(),
  unique (restaurant_id, id)
);
create index ecrans_restaurant on public.ecrans (restaurant_id, cree_le);

-- Ce que montre un écran de préparation : des postes, des catégories, ou rien (= tout).
create table public.affectations_ecrans (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  ecran_id uuid not null,
  poste_id uuid,
  categorie_id uuid,
  check ((poste_id is null) <> (categorie_id is null)),
  foreign key (restaurant_id, ecran_id) references public.ecrans (restaurant_id, id) on delete cascade,
  foreign key (restaurant_id, poste_id) references public.postes_preparation (restaurant_id, id) on delete cascade,
  foreign key (restaurant_id, categorie_id) references public.categories (restaurant_id, id) on delete cascade
);
create unique index affectations_ecrans_unique on public.affectations_ecrans (ecran_id, poste_id, categorie_id)
  nulls not distinct;

create table public.codes_appairage (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  ecran_id uuid not null references public.ecrans (id) on delete cascade,
  appareil_id uuid references public.appareils (id) on delete set null,
  -- SHA-256 du code : le code en clair n'est montré qu'une fois.
  code_hash text not null unique,
  expire_le timestamptz not null,
  utilise_le timestamptz,
  cree_par uuid references public.utilisateurs (id) on delete set null default auth.uid(),
  cree_le timestamptz not null default now()
);

-- Essais d'appairage refusés, par origine (adresse IP) : limite les essais au hasard.
create table public.echecs_appairage (
  id bigint generated always as identity primary key,
  origine text not null check (char_length(origine) <= 100),
  le timestamptz not null default now()
);
create index echecs_appairage_origine on public.echecs_appairage (origine, le);

-- -----------------------------------------------------------------------------
-- Tâches de préparation : une ligne de commande × un poste (R11.1)
-- -----------------------------------------------------------------------------
create table public.taches_preparation (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  commande_id uuid not null,
  ligne_id uuid not null,
  -- null : pas de poste, la tâche va vers les écrans « toutes commandes ».
  poste_id uuid references public.postes_preparation (id) on delete set null,
  categorie_id uuid references public.categories (id) on delete set null,
  quantite integer not null check (quantite between 1 and 99),
  quantite_prete integer not null default 0,
  statut public.statut_tache not null default 'en_attente',
  recue_le timestamptz not null default now(),
  debut_le timestamptz,
  prete_le timestamptz,
  -- Touché quand la commande change, pour prévenir les écrans en temps réel.
  maj_le timestamptz not null default now(),
  check (quantite_prete between 0 and quantite),
  foreign key (restaurant_id, commande_id) references public.commandes (restaurant_id, id) on delete cascade,
  foreign key (restaurant_id, ligne_id) references public.lignes_commande (restaurant_id, id) on delete cascade
);
create unique index taches_ligne_poste on public.taches_preparation (ligne_id, poste_id) nulls not distinct;
create index taches_commande on public.taches_preparation (commande_id);
create index taches_en_cours on public.taches_preparation (restaurant_id, statut)
  where statut in ('en_attente', 'en_preparation');

-- Historique de chaque validation (R11.5), jamais modifié.
create table public.validations_preparation (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  tache_id uuid not null references public.taches_preparation (id) on delete cascade,
  poste_id uuid,
  quantite integer not null,
  statut_precedent public.statut_tache not null,
  nouveau_statut public.statut_tache not null,
  employe_id uuid references public.utilisateurs (id) on delete set null,
  appareil_id uuid references public.appareils (id) on delete set null,
  correction boolean not null default false,
  justification text check (char_length(justification) <= 200),
  le timestamptz not null default now()
);
create index validations_tache on public.validations_preparation (tache_id, le);

create trigger validations_preparation_immuables before update or delete on public.validations_preparation
  for each row execute function prive.refuser_modification();

-- -----------------------------------------------------------------------------
-- Règles de formule
-- -----------------------------------------------------------------------------
create or replace function prive.verifier_poste_premium()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not prive.fonctionnalite_active(new.restaurant_id, 'postes_preparation') then
    raise exception 'Les postes de préparation sont réservés à la formule Premium' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger postes_preparation_premium before insert on public.postes_preparation
  for each row execute function prive.verifier_poste_premium();

-- Essentielle : 1 écran « toutes commandes ». Premium : écrans par poste ou catégorie, sans limite.
create or replace function prive.verifier_ecran()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  limite integer;
begin
  if tg_op = 'INSERT' or new.type is distinct from old.type then
    if new.type = 'preparation' and not prive.fonctionnalite_active(new.restaurant_id, 'postes_preparation') then
      raise exception 'Les écrans par poste ou par catégorie sont réservés à la formule Premium' using errcode = '42501';
    end if;
    if new.type in ('comptoir', 'statut_client')
       and not prive.fonctionnalite_active(new.restaurant_id, 'ecran_comptoir_public') then
      raise exception 'L''écran comptoir et l''écran public sont réservés à la formule Premium' using errcode = '42501';
    end if;
  end if;
  if new.actif and (tg_op = 'INSERT' or not old.actif) then
    limite := prive.limite_fonctionnalite(new.restaurant_id, 'ecrans');
    if limite is not null and (select count(*) from public.ecrans e
        where e.restaurant_id = new.restaurant_id and e.actif and e.id <> new.id) >= limite then
      raise exception 'Votre formule permet % écran(s) actif(s). Passez en Premium pour en ajouter.', limite
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger ecrans_formule before insert or update on public.ecrans
  for each row execute function prive.verifier_ecran();

-- Après un passage en formule inférieure, ce qui dépasse est conservé mais désactivé (R2.3).
create or replace function prive.ecran_utilisable(ecran uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select e.actif
      and case e.type
        when 'toutes_commandes' then true
        when 'preparation' then prive.fonctionnalite_active(e.restaurant_id, 'postes_preparation')
        else prive.fonctionnalite_active(e.restaurant_id, 'ecran_comptoir_public') end
      and (
        prive.limite_fonctionnalite(e.restaurant_id, 'ecrans') is null
        or (select count(*) from public.ecrans autre
            where autre.restaurant_id = e.restaurant_id and autre.actif
              and (autre.cree_le, autre.id) < (e.cree_le, e.id))
           < prive.limite_fonctionnalite(e.restaurant_id, 'ecrans'))
    from public.ecrans e where e.id = ecran), false);
$$;

-- -----------------------------------------------------------------------------
-- Appareil connecté et périmètre d'un écran
-- -----------------------------------------------------------------------------
create or replace function prive.appareil_courant()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.id from public.appareils a
  join public.restaurants r on r.id = a.restaurant_id
  where a.utilisateur_id = (select auth.uid()) and a.revoque_le is null
    and r.statut in ('actif', 'paiement_en_retard');
$$;

-- Vrai si l'écran montre une tâche de ce poste ou de cette catégorie.
create or replace function prive.ecran_couvre(ecran uuid, poste uuid, categorie uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select e.type <> 'preparation'
      or not exists (select 1 from public.affectations_ecrans a where a.ecran_id = e.id)
      or exists (select 1 from public.affectations_ecrans a where a.ecran_id = e.id
        and (a.poste_id = poste or a.categorie_id = categorie))
    from public.ecrans e where e.id = ecran), false);
$$;

-- Un employé de cuisine ou un gestionnaire du matériel, ou l'appareil appairé à cet écran.
create or replace function prive.peut_utiliser_ecran(ecran uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.ecrans e where e.id = ecran and (
      prive.a_permission(e.restaurant_id, 'preparation.valider')
      or prive.a_permission(e.restaurant_id, 'materiel.gerer')
      or (e.appareil_id is not null and e.appareil_id = prive.appareil_courant())));
$$;

-- L'appareil appairé voit les tâches de son restaurant couvertes par son écran.
create or replace function prive.appareil_voit_tache(restaurant uuid, poste uuid, categorie uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.ecrans e
    where e.appareil_id = prive.appareil_courant() and e.restaurant_id = restaurant and e.actif
      and prive.ecran_couvre(e.id, poste, categorie));
$$;

-- -----------------------------------------------------------------------------
-- Envoi en cuisine : une tâche par poste concerné (R11.1, R5.7)
-- -----------------------------------------------------------------------------
create or replace function prive.envoyer_en_cuisine(commande uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  avec_postes boolean;
begin
  select co.id, co.restaurant_id, co.statut into c from public.commandes co where co.id = commande;
  if c.id is null or c.statut not in ('nouvelle', 'en_preparation') then
    return;
  end if;
  if exists (select 1 from public.taches_preparation t where t.commande_id = commande) then
    return;
  end if;
  -- Sans la formule Premium, tout va vers l'écran « toutes commandes ».
  avec_postes := prive.fonctionnalite_active(c.restaurant_id, 'postes_preparation');

  insert into public.taches_preparation (restaurant_id, commande_id, ligne_id, poste_id, categorie_id, quantite)
  with lignes as (
    select l.id, l.produit_id, l.categorie_id, l.quantite
    from public.lignes_commande l
    where l.commande_id = commande and l.statut <> 'annulee'
  ),
  postes as (
    -- Postes du produit et des produits choisis dans un menu (ex. la boisson du menu).
    select distinct li.id as ligne_id, pp.poste_id
    from lignes li
    join public.produits_postes pp on pp.produit_id = li.produit_id
      or pp.produit_id in (select o.produit_lie_id from public.options_lignes_commande o
                           where o.ligne_id = li.id and o.produit_lie_id is not null)
    join public.postes_preparation po on po.id = pp.poste_id and po.actif
    where avec_postes
  )
  select c.restaurant_id, commande, li.id, po.poste_id, li.categorie_id, li.quantite
  from lignes li
  left join postes po on po.ligne_id = li.id
  on conflict do nothing;
end;
$$;

-- Chaque événement de commande met la préparation à jour : envoi en cuisine à la
-- validation (ou au paiement), annulation des tâches, signal aux écrans.
create or replace function prive.suivre_evenement_commande()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.evenement in ('creation', 'statut') then
    perform prive.envoyer_en_cuisine(new.commande_id);
  end if;
  if new.evenement = 'annulation' then
    update public.taches_preparation set statut = 'annulee', maj_le = now()
    where commande_id = new.commande_id and statut <> 'annulee';
  elsif new.evenement = 'statut' and new.nouveau in ('prete', 'servie', 'recuperee') then
    update public.taches_preparation set maj_le = now() where commande_id = new.commande_id;
  end if;
  return new;
end;
$$;

create trigger historique_commandes_preparation after insert on public.historique_commandes
  for each row execute function prive.suivre_evenement_commande();

-- Statut des lignes et de la commande à partir des tâches (R11.2).
create or replace function prive.actualiser_preparation(commande uuid, apres_correction boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actuelle record;
  toutes_pretes boolean;
  demarree boolean;
  nouveau public.statut_commande;
begin
  update public.lignes_commande l set statut = s.statut
  from (
    select t.ligne_id,
      case when bool_and(t.statut = 'prete') then 'prete'::public.statut_ligne
           when bool_or(t.statut <> 'en_attente') then 'en_preparation'::public.statut_ligne
           else 'en_attente'::public.statut_ligne end as statut
    from public.taches_preparation t
    where t.commande_id = commande and t.statut <> 'annulee'
    group by t.ligne_id
  ) s
  where l.id = s.ligne_id and l.statut <> 'annulee' and l.statut is distinct from s.statut;

  select bool_and(t.statut = 'prete'), bool_or(t.statut <> 'en_attente') into toutes_pretes, demarree
  from public.taches_preparation t where t.commande_id = commande and t.statut <> 'annulee';

  select c.restaurant_id, c.statut into actuelle from public.commandes c where c.id = commande for update;
  nouveau := actuelle.statut;
  if actuelle.statut in ('nouvelle', 'en_preparation') and toutes_pretes then
    nouveau := 'prete';
  elsif actuelle.statut = 'nouvelle' and demarree then
    nouveau := 'en_preparation';
  elsif apres_correction and actuelle.statut = 'prete' and not coalesce(toutes_pretes, true) then
    nouveau := 'en_preparation';
  end if;
  if nouveau <> actuelle.statut then
    update public.commandes set statut = nouveau,
      prete_le = case when nouveau = 'prete' then now() else null end
    where id = commande;
    insert into public.historique_commandes (restaurant_id, commande_id, evenement, ancien, nouveau)
    values (actuelle.restaurant_id, commande, 'statut', actuelle.statut::text, nouveau::text);
  end if;
end;
$$;

-- Droit d'agir sur une tâche : employé de cuisine, ou l'écran appairé qui la montre.
create or replace function prive.acces_tache(restaurant uuid, poste uuid, categorie uuid, ecran uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select prive.a_permission(restaurant, 'preparation.valider')
    or (ecran is not null and exists (
      select 1 from public.ecrans e
      where e.id = ecran and e.restaurant_id = restaurant
        and e.appareil_id is not null and e.appareil_id = prive.appareil_courant()
        and prive.ecran_utilisable(e.id) and prive.ecran_couvre(e.id, poste, categorie)));
$$;

-- -----------------------------------------------------------------------------
-- Flux d'un écran : tâches des commandes en cuisine, dans l'ordre d'arrivée (R11.8, R11.9)
-- -----------------------------------------------------------------------------
create or replace function public.flux_ecran(ecran uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e record;
  appareil uuid := prive.appareil_courant();
  blocage text;
  taches jsonb := '[]';
begin
  select ec.* into e from public.ecrans ec where ec.id = ecran;
  if e.id is null or not prive.peut_utiliser_ecran(ecran) then
    raise exception 'Écran introuvable' using errcode = 'P0002';
  end if;
  -- Indicateur de connexion de l'appareil (au plus une écriture toutes les 20 secondes).
  if appareil is not null and e.appareil_id = appareil then
    update public.appareils set derniere_activite_le = now()
    where id = appareil and (derniere_activite_le is null or derniere_activite_le < now() - interval '20 seconds');
  end if;

  blocage := case
    when not e.actif then 'Cet écran est désactivé.'
    when not prive.ecran_utilisable(ecran) then 'Cet écran n''est pas inclus dans votre formule.'
  end;

  if blocage is null then
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', t.id, 'commande_id', c.id, 'numero', c.numero, 'mode', c.mode,
        'emplacement', c.emplacement, 'prenom_client', c.prenom_client,
        'instructions_commande', c.instructions, 'commande_recue_le', c.validee_le,
        'statut_commande', c.statut,
        'produit', l.nom_produit, 'variante', l.nom_variante, 'instructions', l.instructions,
        'options', coalesce((select jsonb_agg(jsonb_build_object('nom', o.nom_choix, 'quantite', o.quantite)
                              order by o.etape_titre, o.nom_choix)
                             from public.options_lignes_commande o where o.ligne_id = l.id), '[]'::jsonb),
        'quantite', t.quantite, 'quantite_prete', t.quantite_prete, 'statut', t.statut,
        'poste', case when po.id is null then null
                 else jsonb_build_object('id', po.id, 'nom', po.nom, 'couleur', po.couleur) end,
        'recue_le', t.recue_le)
        order by c.validee_le, c.numero, l.position, po.position nulls first), '[]'::jsonb)
    into taches
    from public.taches_preparation t
    join public.commandes c on c.id = t.commande_id
    join public.lignes_commande l on l.id = t.ligne_id
    left join public.postes_preparation po on po.id = t.poste_id
    where t.restaurant_id = e.restaurant_id
      and c.statut in ('nouvelle', 'en_preparation')
      and t.statut <> 'annulee'
      and prive.ecran_couvre(ecran, t.poste_id, t.categorie_id);
  end if;

  return jsonb_build_object(
    'ecran', jsonb_build_object('id', e.id, 'restaurant_id', e.restaurant_id, 'nom', e.nom, 'type', e.type,
      'affichage', e.affichage, 'orientation', e.orientation, 'parametres', e.parametres),
    'appareil', appareil is not null and e.appareil_id = appareil,
    'bloque', blocage,
    'maintenant', now(),
    'taches', taches);
end;
$$;

-- L'écran de l'appareil connecté.
create or replace function public.mon_ecran()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select e.id from public.ecrans e where e.appareil_id is not null and e.appareil_id = prive.appareil_courant();
$$;

-- -----------------------------------------------------------------------------
-- Démarrage, validation par quantité, correction, réaffectation (R11.3 à R11.7)
-- -----------------------------------------------------------------------------
create or replace function public.demarrer_tache(tache uuid, ecran uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t record;
  appareil uuid := prive.appareil_courant();
begin
  select ta.*, c.statut as statut_commande into t
  from public.taches_preparation ta join public.commandes c on c.id = ta.commande_id
  where ta.id = tache for update of ta;
  if t.id is null or not prive.acces_tache(t.restaurant_id, t.poste_id, t.categorie_id, ecran) then
    raise exception 'Produit introuvable' using errcode = 'P0002';
  end if;
  if t.statut_commande not in ('nouvelle', 'en_preparation') then
    raise exception 'Cette commande n''est plus en préparation' using errcode = '22023';
  end if;
  if t.statut <> 'en_attente' then
    return;
  end if;
  update public.taches_preparation set statut = 'en_preparation', debut_le = now(), maj_le = now()
  where id = tache;
  insert into public.validations_preparation (restaurant_id, tache_id, poste_id, quantite, statut_precedent,
    nouveau_statut, employe_id, appareil_id)
  values (t.restaurant_id, tache, t.poste_id, 0, 'en_attente', 'en_preparation',
    case when appareil is null then auth.uid() end, appareil);
  perform prive.actualiser_preparation(t.commande_id, false);
end;
$$;

create or replace function public.valider_tache(tache uuid, quantite integer default null, ecran uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t record;
  appareil uuid := prive.appareil_courant();
  a_valider integer;
  nouveau public.statut_tache;
begin
  select ta.*, c.statut as statut_commande into t
  from public.taches_preparation ta join public.commandes c on c.id = ta.commande_id
  where ta.id = tache for update of ta;
  if t.id is null or not prive.acces_tache(t.restaurant_id, t.poste_id, t.categorie_id, ecran) then
    raise exception 'Produit introuvable' using errcode = 'P0002';
  end if;
  if t.statut_commande not in ('nouvelle', 'en_preparation') then
    raise exception 'Cette commande n''est plus en préparation' using errcode = '22023';
  end if;
  if t.statut in ('prete', 'annulee') then
    raise exception 'Ce produit est déjà prêt' using errcode = '22023';
  end if;
  a_valider := coalesce(quantite, t.quantite - t.quantite_prete);
  if a_valider < 1 or a_valider > t.quantite - t.quantite_prete then
    raise exception 'Quantité invalide : % restant(s)', t.quantite - t.quantite_prete using errcode = '22023';
  end if;
  nouveau := case when t.quantite_prete + a_valider = t.quantite then 'prete' else 'en_preparation' end;
  update public.taches_preparation set quantite_prete = t.quantite_prete + a_valider, statut = nouveau,
    debut_le = coalesce(debut_le, now()),
    prete_le = case when nouveau = 'prete' then now() end,
    maj_le = now()
  where id = tache;
  insert into public.validations_preparation (restaurant_id, tache_id, poste_id, quantite, statut_precedent,
    nouveau_statut, employe_id, appareil_id)
  values (t.restaurant_id, tache, t.poste_id, a_valider, t.statut, nouveau,
    case when appareil is null then auth.uid() end, appareil);
  perform prive.actualiser_preparation(t.commande_id, false);
end;
$$;

-- Un responsable corrige une validation erronée, avec une justification (R11.6).
create or replace function public.corriger_tache(tache uuid, quantite_prete integer, justification text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t record;
  nouveau public.statut_tache;
begin
  select ta.*, c.statut as statut_commande into t
  from public.taches_preparation ta join public.commandes c on c.id = ta.commande_id
  where ta.id = tache for update of ta;
  if t.id is null or not prive.a_permission(t.restaurant_id, 'preparation.valider') then
    raise exception 'Produit introuvable' using errcode = 'P0002';
  end if;
  if not prive.a_permission(t.restaurant_id, 'preparation.corriger') then
    raise exception 'Vous n''avez pas le droit de corriger une validation' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(justification, ''))) not between 3 and 200 then
    raise exception 'Indiquez la raison de la correction' using errcode = '22023';
  end if;
  if t.statut_commande not in ('nouvelle', 'en_preparation', 'prete') or t.statut = 'annulee' then
    raise exception 'Cette commande est terminée' using errcode = '22023';
  end if;
  if quantite_prete is null or quantite_prete < 0 or quantite_prete > t.quantite then
    raise exception 'Quantité invalide : entre 0 et %', t.quantite using errcode = '22023';
  end if;
  if quantite_prete = t.quantite_prete then
    raise exception 'Rien à corriger' using errcode = '22023';
  end if;
  nouveau := case when quantite_prete = t.quantite then 'prete'
                  when quantite_prete = 0 and t.debut_le is null then 'en_attente'
                  else 'en_preparation' end;
  update public.taches_preparation set quantite_prete = corriger_tache.quantite_prete, statut = nouveau,
    prete_le = case when nouveau = 'prete' then now() end, maj_le = now()
  where id = tache;
  insert into public.validations_preparation (restaurant_id, tache_id, poste_id, quantite, statut_precedent,
    nouveau_statut, employe_id, correction, justification)
  values (t.restaurant_id, tache, t.poste_id, corriger_tache.quantite_prete - t.quantite_prete, t.statut, nouveau,
    auth.uid(), true, btrim(justification));
  perform prive.actualiser_preparation(t.commande_id, true);
end;
$$;

-- Une tâche peut passer à un autre poste (R11.7).
create or replace function public.reaffecter_tache(tache uuid, poste uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t record;
  ancien text;
  nouveau text;
begin
  select ta.* into t from public.taches_preparation ta where ta.id = tache for update;
  if t.id is null or not prive.a_permission(t.restaurant_id, 'preparation.valider') then
    raise exception 'Produit introuvable' using errcode = 'P0002';
  end if;
  if not prive.a_permission(t.restaurant_id, 'preparation.corriger') then
    raise exception 'Vous n''avez pas le droit de réaffecter un produit' using errcode = '42501';
  end if;
  if t.statut in ('prete', 'annulee') then
    raise exception 'Ce produit n''est plus à préparer' using errcode = '22023';
  end if;
  select p.nom into nouveau from public.postes_preparation p
  where p.id = poste and p.restaurant_id = t.restaurant_id and p.actif;
  if nouveau is null then
    raise exception 'Poste inconnu' using errcode = '22023';
  end if;
  if t.poste_id = poste then
    return;
  end if;
  select p.nom into ancien from public.postes_preparation p where p.id = t.poste_id;
  begin
    update public.taches_preparation set poste_id = poste, maj_le = now() where id = tache;
  exception when unique_violation then
    raise exception 'Ce produit est déjà prévu au poste %', nouveau using errcode = '22023';
  end;
  insert into public.historique_commandes (restaurant_id, commande_id, evenement, ancien, nouveau)
  values (t.restaurant_id, t.commande_id, 'reaffectation', coalesce(ancien, 'Sans poste'), nouveau);
end;
$$;

-- -----------------------------------------------------------------------------
-- Appairage des appareils (SECURITY.md §3.3)
-- -----------------------------------------------------------------------------
-- Code à usage unique, valable 10 minutes, montré une seule fois.
create or replace function public.creer_code_appairage(ecran uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  restaurant uuid;
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  octets bytea := extensions.gen_random_bytes(8);
  code text := '';
begin
  select e.restaurant_id into restaurant from public.ecrans e where e.id = ecran;
  if restaurant is null or not prive.a_permission(restaurant, 'materiel.gerer') then
    raise exception 'Écran introuvable' using errcode = 'P0002';
  end if;
  if not prive.ecran_utilisable(ecran) then
    raise exception 'Cet écran est désactivé ou hors de votre formule' using errcode = '22023';
  end if;
  for i in 0..7 loop
    -- 32 caractères : chaque octet donne un caractère sans biais.
    code := code || substr(alphabet, 1 + get_byte(octets, i) % 32, 1);
  end loop;
  -- Un seul code valable à la fois par écran.
  update public.codes_appairage set expire_le = now()
  where codes_appairage.ecran_id = ecran and utilise_le is null and expire_le > now();
  insert into public.codes_appairage (restaurant_id, ecran_id, code_hash, expire_le)
  values (restaurant, ecran, encode(extensions.digest(code, 'sha256'), 'hex'), now() + interval '10 minutes');
  return code;
end;
$$;

-- Appelée par le serveur (clé secrète) quand un appareil saisit un code.
-- Renvoie {ok, message} ou {ok, appareil, restaurant, ecran, ancien_utilisateur}.
create or replace function public.utiliser_code_appairage(code text, origine text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  saisi text := upper(regexp_replace(coalesce(code, ''), '[^A-Za-z0-9]', '', 'g'));
  trouve record;
  e record;
  ancien uuid;
  nouvel_appareil uuid;
  source text := left(coalesce(nullif(origine, ''), 'inconnue'), 100);
begin
  if (select count(*) from public.echecs_appairage ea
      where ea.origine = source and ea.le > now() - interval '15 minutes') >= 10 then
    return jsonb_build_object('ok', false, 'message', 'Trop d''essais. Réessayez dans 15 minutes.');
  end if;

  select ca.* into trouve from public.codes_appairage ca
  where ca.code_hash = encode(extensions.digest(saisi, 'sha256'), 'hex')
    and ca.utilise_le is null and ca.expire_le > now()
  for update;
  if trouve.id is null then
    insert into public.echecs_appairage (origine) values (source);
    return jsonb_build_object('ok', false, 'message', 'Code invalide ou expiré.');
  end if;

  select ec.* into e from public.ecrans ec where ec.id = trouve.ecran_id for update;
  if not exists (select 1 from public.restaurants r
                 where r.id = e.restaurant_id and r.statut in ('actif', 'paiement_en_retard'))
     or not prive.ecran_utilisable(e.id) then
    return jsonb_build_object('ok', false, 'message', 'Cet écran n''est pas disponible.');
  end if;

  -- L'ancien appareil de cet écran est révoqué : un écran = un appareil.
  if e.appareil_id is not null then
    update public.appareils set revoque_le = now() where id = e.appareil_id and revoque_le is null
    returning utilisateur_id into ancien;
  end if;
  insert into public.appareils (restaurant_id, type, nom) values (e.restaurant_id, 'ecran', e.nom)
  returning id into nouvel_appareil;
  update public.ecrans set appareil_id = nouvel_appareil where id = e.id;
  update public.codes_appairage set utilise_le = now(), appareil_id = nouvel_appareil where id = trouve.id;
  insert into public.journaux_activite (restaurant_id, acteur_type, action, cible_table, cible_id, details)
  values (e.restaurant_id, 'systeme', 'appareil.appairage', 'ecrans', e.id,
    jsonb_build_object('appareil', nouvel_appareil));

  return jsonb_build_object('ok', true, 'appareil', nouvel_appareil, 'restaurant', e.restaurant_id,
    'ecran', e.id, 'ancien_utilisateur', ancien);
end;
$$;

-- Relie le compte technique créé par le serveur à l'appareil.
create or replace function public.lier_compte_appareil(appareil uuid, utilisateur uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.appareils set utilisateur_id = utilisateur, derniere_activite_le = now()
  where id = appareil and utilisateur_id is null and revoque_le is null;
  if not found then
    raise exception 'Appareil introuvable' using errcode = 'P0002';
  end if;
  update public.utilisateurs set type = 'appareil' where id = utilisateur;
end;
$$;

-- Révocation immédiate depuis l'espace restaurant. Renvoie le compte technique à supprimer.
create or replace function public.revoquer_appareil(appareil uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  a record;
begin
  select ap.* into a from public.appareils ap where ap.id = appareil for update;
  if a.id is null or not prive.a_permission(a.restaurant_id, 'materiel.gerer') then
    raise exception 'Appareil introuvable' using errcode = 'P0002';
  end if;
  update public.appareils set revoque_le = coalesce(revoque_le, now()) where id = appareil;
  update public.ecrans set appareil_id = null where appareil_id = appareil;
  insert into public.journaux_activite (restaurant_id, acteur_id, acteur_type, action, cible_table, cible_id)
  values (a.restaurant_id, auth.uid(), 'utilisateur', 'appareil.revocation', 'appareils', appareil);
  return a.utilisateur_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Droits
-- -----------------------------------------------------------------------------
alter table public.postes_preparation enable row level security;
alter table public.produits_postes enable row level security;
alter table public.appareils enable row level security;
alter table public.ecrans enable row level security;
alter table public.affectations_ecrans enable row level security;
alter table public.codes_appairage enable row level security;
alter table public.echecs_appairage enable row level security;
alter table public.taches_preparation enable row level security;
alter table public.validations_preparation enable row level security;

create policy postes_lecture on public.postes_preparation for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
create policy postes_ecriture on public.postes_preparation for all to authenticated
  using ((select prive.a_permission(restaurant_id, 'materiel.gerer')))
  with check ((select prive.a_permission(restaurant_id, 'materiel.gerer')));

create policy produits_postes_lecture on public.produits_postes for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
create policy produits_postes_ecriture on public.produits_postes for all to authenticated
  using ((select prive.a_permission(restaurant_id, 'catalogue.modifier')))
  with check ((select prive.a_permission(restaurant_id, 'catalogue.modifier')));

create policy appareils_lecture on public.appareils for select to authenticated
  using ((select prive.a_permission(restaurant_id, 'materiel.gerer')));

create policy ecrans_lecture on public.ecrans for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
create policy ecrans_ecriture on public.ecrans for all to authenticated
  using ((select prive.a_permission(restaurant_id, 'materiel.gerer')))
  with check ((select prive.a_permission(restaurant_id, 'materiel.gerer')));

create policy affectations_lecture on public.affectations_ecrans for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
create policy affectations_ecriture on public.affectations_ecrans for all to authenticated
  using ((select prive.a_permission(restaurant_id, 'materiel.gerer')))
  with check ((select prive.a_permission(restaurant_id, 'materiel.gerer')));

-- Tâches : l'équipe en cuisine et en salle, ou l'appareil de l'écran qui les montre.
create policy taches_lecture on public.taches_preparation for select to authenticated
  using ((select prive.a_permission(restaurant_id, 'preparation.valider'))
    or (select prive.a_permission(restaurant_id, 'commandes.creer'))
    or prive.appareil_voit_tache(restaurant_id, poste_id, categorie_id));

create policy validations_lecture on public.validations_preparation for select to authenticated
  using ((select prive.a_permission(restaurant_id, 'preparation.valider')));

revoke all on public.postes_preparation, public.produits_postes, public.appareils, public.ecrans,
  public.affectations_ecrans, public.codes_appairage, public.echecs_appairage,
  public.taches_preparation, public.validations_preparation from anon, authenticated;
grant select, delete on public.postes_preparation to authenticated;
grant insert (restaurant_id, nom, couleur, temps_preparation_minutes, position, actif)
  on public.postes_preparation to authenticated;
grant update (nom, couleur, temps_preparation_minutes, position, actif) on public.postes_preparation to authenticated;
grant select, insert, delete on public.produits_postes to authenticated;
grant select on public.appareils to authenticated;
grant select, delete on public.ecrans to authenticated;
grant insert (restaurant_id, nom, type, orientation, affichage, parametres, actif) on public.ecrans to authenticated;
grant update (nom, type, orientation, affichage, parametres, actif) on public.ecrans to authenticated;
grant select, insert, delete on public.affectations_ecrans to authenticated;
grant select on public.taches_preparation, public.validations_preparation to authenticated;
grant select, insert, update, delete on public.postes_preparation, public.produits_postes, public.appareils,
  public.ecrans, public.affectations_ecrans, public.codes_appairage, public.echecs_appairage,
  public.taches_preparation, public.validations_preparation to service_role;

revoke execute on function prive.verifier_poste_premium() from public;
revoke execute on function prive.verifier_ecran() from public;
revoke execute on function prive.ecran_utilisable(uuid) from public;
revoke execute on function prive.appareil_courant() from public;
revoke execute on function prive.ecran_couvre(uuid, uuid, uuid) from public;
revoke execute on function prive.peut_utiliser_ecran(uuid) from public;
revoke execute on function prive.appareil_voit_tache(uuid, uuid, uuid) from public;
revoke execute on function prive.envoyer_en_cuisine(uuid) from public;
revoke execute on function prive.suivre_evenement_commande() from public;
revoke execute on function prive.actualiser_preparation(uuid, boolean) from public;
revoke execute on function prive.acces_tache(uuid, uuid, uuid, uuid) from public;
grant execute on function prive.appareil_courant() to authenticated;
grant execute on function prive.ecran_couvre(uuid, uuid, uuid) to authenticated;
grant execute on function prive.appareil_voit_tache(uuid, uuid, uuid) to authenticated;

revoke execute on function public.flux_ecran(uuid) from public, anon;
revoke execute on function public.mon_ecran() from public, anon;
revoke execute on function public.demarrer_tache(uuid, uuid) from public, anon;
revoke execute on function public.valider_tache(uuid, integer, uuid) from public, anon;
revoke execute on function public.corriger_tache(uuid, integer, text) from public, anon;
revoke execute on function public.reaffecter_tache(uuid, uuid) from public, anon;
revoke execute on function public.creer_code_appairage(uuid) from public, anon;
revoke execute on function public.utiliser_code_appairage(text, text) from public, anon, authenticated;
revoke execute on function public.lier_compte_appareil(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.revoquer_appareil(uuid) from public, anon;
grant execute on function public.flux_ecran(uuid) to authenticated;
grant execute on function public.mon_ecran() to authenticated;
grant execute on function public.demarrer_tache(uuid, uuid) to authenticated;
grant execute on function public.valider_tache(uuid, integer, uuid) to authenticated;
grant execute on function public.corriger_tache(uuid, integer, text) to authenticated;
grant execute on function public.reaffecter_tache(uuid, uuid) to authenticated;
grant execute on function public.creer_code_appairage(uuid) to authenticated;
grant execute on function public.revoquer_appareil(uuid) to authenticated;
grant execute on function public.utiliser_code_appairage(text, text) to service_role;
grant execute on function public.lier_compte_appareil(uuid, uuid) to service_role;

-- Temps réel : les écrans sont prévenus de chaque changement de tâche (RLS appliquée).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.taches_preparation;
  end if;
end;
$$;

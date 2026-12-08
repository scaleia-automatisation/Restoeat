-- =============================================================================
-- Bloc B15 : imprimantes, règles et destinations, file d'impression, Print Bridge.
-- Règles R15.1 à R15.5 (docs/BUSINESS_RULES.md), ARCHITECTURE.md §9, SECURITY.md §3.3.
-- Les travaux naissent en base (identifiant unique : jamais deux fois le même document
-- automatique) ; le Print Bridge les réserve de façon atomique puis confirme.
-- =============================================================================

create type public.usage_imprimante as enum ('ticket', 'etiquette');
create type public.connexion_imprimante as enum ('reseau', 'usb', 'epos');
create type public.langage_imprimante as enum ('escpos', 'tspl', 'zpl');
create type public.document_impression as enum (
  'ticket_client', 'ticket_preparation', 'ticket_caisse', 'etiquette', 'test');
create type public.declencheur_impression as enum ('commande_validee', 'commande_payee', 'manuel');
create type public.statut_impression as enum ('en_attente', 'reserve', 'imprime', 'erreur', 'a_verifier', 'annule');

-- -----------------------------------------------------------------------------
-- Appairage d'un Print Bridge : même code à usage unique que pour un écran.
-- -----------------------------------------------------------------------------
alter table public.codes_appairage add column type public.type_appareil not null default 'ecran';
alter table public.codes_appairage alter column ecran_id drop not null;
alter table public.codes_appairage add constraint codes_appairage_cible
  check ((type = 'ecran') = (ecran_id is not null));

-- -----------------------------------------------------------------------------
-- Imprimantes et règles
-- -----------------------------------------------------------------------------
create table public.imprimantes (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  nom text not null check (char_length(btrim(nom)) between 1 and 40),
  usage public.usage_imprimante not null default 'ticket',
  connexion public.connexion_imprimante not null default 'reseau',
  adresse_ip text check (adresse_ip ~ '^[A-Za-z0-9.:-]{1,100}$'),
  port integer not null default 9100 check (port between 1 and 65535),
  -- Nom de l'imprimante partagée sous Windows (USB).
  nom_systeme text check (char_length(nom_systeme) between 1 and 100),
  largeur_mm integer not null default 80 check (largeur_mm in (58, 80)),
  langage public.langage_imprimante not null default 'escpos',
  -- Bridge qui la pilote ; null : n'importe quel Bridge du restaurant.
  pont_id uuid references public.appareils (id) on delete set null,
  impression_auto boolean not null default true,
  actif boolean not null default true,
  derniere_erreur text check (char_length(derniere_erreur) <= 300),
  derniere_erreur_le timestamptz,
  cree_le timestamptz not null default now(),
  unique (restaurant_id, id),
  check ((connexion = 'usb' and nom_systeme is not null) or (connexion <> 'usb' and adresse_ip is not null))
);

create table public.regles_impression (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  imprimante_id uuid not null,
  document public.document_impression not null,
  declencheur public.declencheur_impression not null default 'commande_validee',
  -- Destinations (Premium) : seulement les produits de ce poste ou de cette catégorie.
  poste_id uuid,
  categorie_id uuid,
  copies integer not null default 1 check (copies between 1 and 5),
  actif boolean not null default true,
  cree_le timestamptz not null default now(),
  check (document in ('ticket_client', 'ticket_preparation', 'etiquette')),
  check (declencheur <> 'manuel'),
  check (poste_id is null or categorie_id is null),
  foreign key (restaurant_id, imprimante_id) references public.imprimantes (restaurant_id, id) on delete cascade,
  foreign key (restaurant_id, poste_id) references public.postes_preparation (restaurant_id, id) on delete cascade,
  foreign key (restaurant_id, categorie_id) references public.categories (restaurant_id, id) on delete cascade
);
create index regles_impression_restaurant on public.regles_impression (restaurant_id, declencheur) where actif;

create table public.files_impression (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  imprimante_id uuid not null,
  commande_id uuid,
  regle_id uuid references public.regles_impression (id) on delete set null,
  document public.document_impression not null,
  contenu jsonb not null check (jsonb_typeof(contenu) = 'object'),
  -- Identifiant unique de la tâche (R15.4) : un document automatique n'est jamais créé deux fois.
  cle_unicite text not null unique check (char_length(cle_unicite) <= 200),
  statut public.statut_impression not null default 'en_attente',
  tentatives integer not null default 0,
  derniere_erreur text check (char_length(derniere_erreur) <= 300),
  duplicata boolean not null default false,
  reserve_par uuid references public.appareils (id) on delete set null,
  reserve_le timestamptz,
  imprime_le timestamptz,
  cree_par uuid references public.utilisateurs (id) on delete set null default auth.uid(),
  cree_le timestamptz not null default now(),
  maj_le timestamptz not null default now(),
  foreign key (restaurant_id, imprimante_id) references public.imprimantes (restaurant_id, id) on delete cascade,
  foreign key (restaurant_id, commande_id) references public.commandes (restaurant_id, id) on delete cascade
);
create index files_impression_a_faire on public.files_impression (restaurant_id, statut, cree_le)
  where statut in ('en_attente', 'erreur', 'reserve');
create index files_impression_commande on public.files_impression (commande_id, cree_le);

-- -----------------------------------------------------------------------------
-- Règles de formule : Essentielle = 1 imprimante, sans destinations par poste.
-- -----------------------------------------------------------------------------
create or replace function prive.verifier_imprimante()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  limite integer;
begin
  if new.actif and (tg_op = 'INSERT' or not old.actif) then
    limite := prive.limite_fonctionnalite(new.restaurant_id, 'imprimantes');
    if limite is not null and (select count(*) from public.imprimantes i
        where i.restaurant_id = new.restaurant_id and i.actif and i.id <> new.id) >= limite then
      raise exception 'Votre formule permet % imprimante(s) active(s). Passez en Premium pour en ajouter.', limite
        using errcode = '42501';
    end if;
  end if;
  if new.pont_id is not null and not exists (select 1 from public.appareils a
      where a.id = new.pont_id and a.restaurant_id = new.restaurant_id and a.type = 'pont_impression') then
    raise exception 'Print Bridge inconnu' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger imprimantes_formule before insert or update on public.imprimantes
  for each row execute function prive.verifier_imprimante();

create or replace function prive.verifier_regle_impression()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.poste_id is not null or new.categorie_id is not null)
     and not prive.fonctionnalite_active(new.restaurant_id, 'postes_preparation') then
    raise exception 'Les destinations par poste ou par catégorie sont réservées à la formule Premium'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger regles_impression_formule before insert or update on public.regles_impression
  for each row execute function prive.verifier_regle_impression();

-- Une imprimante au-delà de la limite (après passage en formule inférieure) est mise de côté (R2.3).
create or replace function prive.imprimante_utilisable(imprimante uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select i.actif and (
      prive.limite_fonctionnalite(i.restaurant_id, 'imprimantes') is null
      or (select count(*) from public.imprimantes autre
          where autre.restaurant_id = i.restaurant_id and autre.actif
            and (autre.cree_le, autre.id) < (i.cree_le, i.id))
         < prive.limite_fonctionnalite(i.restaurant_id, 'imprimantes'))
    from public.imprimantes i where i.id = imprimante), false);
$$;

-- -----------------------------------------------------------------------------
-- Contenu des documents (rendu en texte par packages/shared, impression/)
-- -----------------------------------------------------------------------------
create or replace function prive.contenu_bon(commande uuid, document public.document_impression,
  poste uuid default null, categorie uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'document', document,
    'restaurant', r.nom,
    'fuseau', r.fuseau_horaire,
    'devise', r.devise,
    'numero', c.numero,
    'mode', c.mode,
    'emplacement', c.emplacement,
    'prenom', c.prenom_client,
    'instructions', c.instructions,
    'cree_le', c.validee_le,
    'poste', (select p.nom from public.postes_preparation p where p.id = poste),
    'total', case when document = 'ticket_client' then c.total - c.remise end,
    'lignes', coalesce((
      select jsonb_agg(jsonb_build_object(
          'quantite', l.quantite, 'nom', l.nom_produit, 'variante', l.nom_variante,
          'instructions', l.instructions,
          'prix', case when document = 'ticket_client' then l.prix_unitaire * l.quantite end,
          'options', coalesce((select jsonb_agg(jsonb_build_object('nom', o.nom_choix, 'quantite', o.quantite)
                                order by o.etape_titre, o.nom_choix)
                               from public.options_lignes_commande o where o.ligne_id = l.id), '[]'::jsonb))
        order by l.position)
      from public.lignes_commande l
      where l.commande_id = c.id and l.statut <> 'annulee'
        and (poste is null or exists (select 1 from public.taches_preparation t
                                      where t.ligne_id = l.id and t.poste_id = poste))
        and (categorie is null or l.categorie_id = categorie)), '[]'::jsonb))
  from public.commandes c join public.restaurants r on r.id = c.restaurant_id
  where c.id = commande;
$$;

-- Travaux automatiques d'une commande selon les règles (R15.1, R15.3, R15.4).
create or replace function prive.creer_travaux(commande uuid, declencheur public.declencheur_impression)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  regle record;
  contenu jsonb;
  crees integer := 0;
  ajoute integer;
begin
  select co.id, co.restaurant_id, co.statut, pr.mode_sortie_commandes into c
  from public.commandes co join public.parametres_restaurants pr on pr.restaurant_id = co.restaurant_id
  where co.id = commande;
  -- Affichage seul : aucune impression automatique.
  if c.id is null or c.statut = 'annulee' or c.mode_sortie_commandes = 'affichage' then
    return 0;
  end if;
  for regle in
    select rg.* from public.regles_impression rg join public.imprimantes i on i.id = rg.imprimante_id
    where rg.restaurant_id = c.restaurant_id and rg.actif and rg.declencheur = creer_travaux.declencheur
      and rg.document in ('ticket_client', 'ticket_preparation')
      and i.actif and i.impression_auto and i.usage = 'ticket' and prive.imprimante_utilisable(i.id)
  loop
    contenu := prive.contenu_bon(commande, regle.document, regle.poste_id, regle.categorie_id);
    -- Un poste sans produit dans cette commande n'imprime rien.
    if jsonb_array_length(contenu -> 'lignes') = 0 then
      continue;
    end if;
    for copie in 1..regle.copies loop
      insert into public.files_impression (restaurant_id, imprimante_id, commande_id, regle_id, document,
        contenu, cle_unicite, cree_par)
      values (c.restaurant_id, regle.imprimante_id, commande, regle.id, regle.document, contenu,
        'auto:' || commande || ':' || regle.id || ':' || copie, null)
      on conflict (cle_unicite) do nothing;
      get diagnostics ajoute = row_count;
      crees := crees + ajoute;
    end loop;
  end loop;
  return crees;
end;
$$;

-- Déclenchement : commande partie en cuisine, ou entièrement payée.
-- (Nommé pour passer après le déclencheur de préparation, qui crée les tâches par poste.)
create or replace function prive.imprimer_apres_evenement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  statut public.statut_commande;
  paiement public.statut_paiement;
begin
  select c.statut, c.statut_paiement into statut, paiement from public.commandes c where c.id = new.commande_id;
  if new.evenement in ('creation', 'statut') and statut in ('nouvelle', 'en_preparation') then
    perform prive.creer_travaux(new.commande_id, 'commande_validee');
  end if;
  if paiement = 'payee' then
    perform prive.creer_travaux(new.commande_id, 'commande_payee');
  end if;
  return new;
end;
$$;

create trigger historique_commandes_suite_impression after insert on public.historique_commandes
  for each row execute function prive.imprimer_apres_evenement();

-- -----------------------------------------------------------------------------
-- Print Bridge (appareil appairé de type pont_impression)
-- -----------------------------------------------------------------------------
create or replace function prive.pont_courant()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.id from public.appareils a
  join public.restaurants r on r.id = a.restaurant_id
  where a.utilisateur_id = (select auth.uid()) and a.type = 'pont_impression' and a.revoque_le is null
    and r.statut in ('actif', 'paiement_en_retard');
$$;

-- Le Bridge voit les travaux des imprimantes qui lui sont rattachées (ou non rattachées).
create or replace function prive.pont_voit_imprimante(imprimante uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.imprimantes i join public.appareils a on a.id = prive.pont_courant()
    where i.id = imprimante and i.restaurant_id = a.restaurant_id and (i.pont_id is null or i.pont_id = a.id));
$$;

-- Au démarrage : les travaux réservés mais jamais confirmés passent « à vérifier »
-- plutôt que d'être réimprimés (ARCHITECTURE.md §9.5).
create or replace function public.pont_demarrage()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  pont uuid := prive.pont_courant();
  restaurant uuid;
  n integer;
begin
  if pont is null then
    raise exception 'Print Bridge non appairé ou révoqué' using errcode = '42501';
  end if;
  select a.restaurant_id into restaurant from public.appareils a where a.id = pont;
  update public.files_impression set statut = 'a_verifier', maj_le = now()
  where reserve_par = pont and statut = 'reserve';
  get diagnostics n = row_count;
  update public.appareils set derniere_activite_le = now() where id = pont;
  return jsonb_build_object('pont', pont, 'restaurant', restaurant, 'a_verifier', n);
end;
$$;

-- Imprimantes à piloter et travaux à faire ; sert aussi de signe de vie.
create or replace function public.pont_travaux()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  pont uuid := prive.pont_courant();
  restaurant uuid;
begin
  if pont is null then
    raise exception 'Print Bridge non appairé ou révoqué' using errcode = '42501';
  end if;
  select a.restaurant_id into restaurant from public.appareils a where a.id = pont;
  update public.appareils set derniere_activite_le = now()
  where id = pont and (derniere_activite_le is null or derniere_activite_le < now() - interval '20 seconds');
  return jsonb_build_object(
    'imprimantes', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'nom', i.nom, 'usage', i.usage,
        'connexion', i.connexion, 'adresse_ip', i.adresse_ip, 'port', i.port, 'nom_systeme', i.nom_systeme,
        'largeur_mm', i.largeur_mm, 'langage', i.langage) order by i.nom)
      from public.imprimantes i
      where i.restaurant_id = restaurant and i.actif and (i.pont_id is null or i.pont_id = pont)
        and prive.imprimante_utilisable(i.id)), '[]'::jsonb),
    'travaux', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'imprimante_id', f.imprimante_id,
        'document', f.document, 'tentatives', f.tentatives) order by f.cree_le)
      from public.files_impression f join public.imprimantes i on i.id = f.imprimante_id
      where f.restaurant_id = restaurant and (i.pont_id is null or i.pont_id = pont)
        and i.actif and prive.imprimante_utilisable(i.id)
        and (f.statut = 'en_attente'
          -- Nouvel essai après une coupure, au plus 5 fois, espacés de 30 secondes (R15.5).
          or (f.statut = 'erreur' and f.tentatives < 5 and f.maj_le < now() - interval '30 seconds'))), '[]'::jsonb));
end;
$$;

-- Réservation atomique : un seul Bridge peut prendre un travail.
create or replace function public.reserver_travail(travail uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  pont uuid := prive.pont_courant();
  f record;
begin
  if pont is null then
    raise exception 'Print Bridge non appairé ou révoqué' using errcode = '42501';
  end if;
  update public.files_impression fi set statut = 'reserve', reserve_par = pont, reserve_le = now(), maj_le = now()
  where fi.id = travail and prive.pont_voit_imprimante(fi.imprimante_id)
    and (fi.statut = 'en_attente' or (fi.statut = 'erreur' and fi.tentatives < 5))
  returning fi.id, fi.imprimante_id, fi.document, fi.contenu, fi.duplicata into f;
  if f.id is null then
    return null;
  end if;
  return jsonb_build_object('id', f.id, 'imprimante_id', f.imprimante_id, 'document', f.document,
    'contenu', f.contenu, 'duplicata', f.duplicata);
end;
$$;

-- Résultat de l'impression : une erreur ne bloque jamais la commande, elle alerte (R15.5).
create or replace function public.terminer_travail(travail uuid, succes boolean, erreur text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  pont uuid := prive.pont_courant();
  imprimante uuid;
begin
  if pont is null then
    raise exception 'Print Bridge non appairé ou révoqué' using errcode = '42501';
  end if;
  update public.files_impression set
    statut = case when succes then 'imprime'::public.statut_impression else 'erreur'::public.statut_impression end,
    imprime_le = case when succes then now() end,
    tentatives = tentatives + case when succes then 0 else 1 end,
    derniere_erreur = case when succes then null else left(coalesce(erreur, 'Erreur inconnue'), 300) end,
    maj_le = now()
  where id = travail and reserve_par = pont and statut = 'reserve'
  returning imprimante_id into imprimante;
  if imprimante is null then
    raise exception 'Travail introuvable ou non réservé' using errcode = 'P0002';
  end if;
  update public.imprimantes set
    derniere_erreur = case when succes then null else left(coalesce(erreur, 'Erreur inconnue'), 300) end,
    derniere_erreur_le = case when succes then null else now() end
  where id = imprimante;
end;
$$;

-- -----------------------------------------------------------------------------
-- Impressions manuelles depuis l'espace restaurant
-- -----------------------------------------------------------------------------
create or replace function prive.verifier_imprimante_manuelle(imprimante uuid, restaurant uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.imprimantes i where i.id = imprimante and i.restaurant_id = restaurant)
     or not prive.imprimante_utilisable(imprimante) then
    raise exception 'Imprimante inconnue ou désactivée' using errcode = '22023';
  end if;
end;
$$;

create or replace function public.imprimer_test(imprimante uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  i record;
  nouvel_id uuid;
begin
  select im.id, im.restaurant_id, im.nom, im.largeur_mm into i from public.imprimantes im where im.id = imprimante;
  if i.id is null or not prive.a_permission(i.restaurant_id, 'materiel.gerer') then
    raise exception 'Imprimante introuvable' using errcode = 'P0002';
  end if;
  perform prive.verifier_imprimante_manuelle(imprimante, i.restaurant_id);
  insert into public.files_impression (restaurant_id, imprimante_id, document, contenu, cle_unicite)
  values (i.restaurant_id, imprimante, 'test',
    jsonb_build_object('document', 'test', 'imprimante', i.nom, 'largeur_mm', i.largeur_mm, 'cree_le', now(),
      'restaurant', (select r.nom from public.restaurants r where r.id = i.restaurant_id)),
    'test:' || gen_random_uuid())
  returning id into nouvel_id;
  return nouvel_id;
end;
$$;

-- Bon de commande ou ticket de préparation à la demande ; « DUPLICATA » s'il a déjà été imprimé (R15.4).
create or replace function public.imprimer_document(commande uuid, imprimante uuid, document public.document_impression)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  restaurant uuid;
  nouvel_id uuid;
begin
  select c.restaurant_id into restaurant from public.commandes c where c.id = commande;
  if restaurant is null or not prive.a_permission(restaurant, 'commandes.creer') then
    raise exception 'Commande introuvable' using errcode = 'P0002';
  end if;
  if document not in ('ticket_client', 'ticket_preparation') then
    raise exception 'Document inconnu' using errcode = '22023';
  end if;
  perform prive.verifier_imprimante_manuelle(imprimante, restaurant);
  insert into public.files_impression (restaurant_id, imprimante_id, commande_id, document, contenu,
    cle_unicite, duplicata)
  values (restaurant, imprimante, commande, document, prive.contenu_bon(commande, document),
    'manuel:' || gen_random_uuid(),
    exists (select 1 from public.files_impression f
            where f.commande_id = imprimer_document.commande and f.document = imprimer_document.document
              and f.statut in ('imprime', 'reserve', 'en_attente', 'a_verifier')))
  returning id into nouvel_id;
  return nouvel_id;
end;
$$;

-- Ticket de caisse figé (B11) envoyé à l'imprimante.
create or replace function public.imprimer_ticket_caisse(ticket uuid, imprimante uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  t record;
  nouvel_id uuid;
begin
  select ti.id, ti.restaurant_id, ti.commande_id, ti.numero, ti.type, ti.contenu, r.devise into t
  from public.tickets ti join public.restaurants r on r.id = ti.restaurant_id where ti.id = ticket;
  if t.id is null or not prive.voit_caisse(t.restaurant_id) then
    raise exception 'Ticket introuvable' using errcode = 'P0002';
  end if;
  perform prive.verifier_imprimante_manuelle(imprimante, t.restaurant_id);
  insert into public.files_impression (restaurant_id, imprimante_id, commande_id, document, contenu,
    cle_unicite, duplicata)
  values (t.restaurant_id, imprimante, t.commande_id, 'ticket_caisse',
    jsonb_build_object('document', 'ticket_caisse', 'numero_ticket', t.numero, 'devise', t.devise,
      'ticket', t.contenu),
    'ticket:' || t.id, t.type = 'duplicata')
  on conflict (cle_unicite) do nothing
  returning id into nouvel_id;
  if nouvel_id is null then
    raise exception 'Ce ticket est déjà parti à l''imprimante : réimprimez-le depuis la caisse (duplicata)'
      using errcode = '22023';
  end if;
  return nouvel_id;
end;
$$;

-- Réimpression depuis l'historique : toujours un duplicata (R15.4).
create or replace function public.reimprimer_travail(travail uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  f record;
  nouvel_id uuid;
begin
  select fi.* into f from public.files_impression fi where fi.id = travail;
  if f.id is null or not (prive.a_permission(f.restaurant_id, 'materiel.gerer')
                          or prive.a_permission(f.restaurant_id, 'commandes.creer')) then
    raise exception 'Impression introuvable' using errcode = 'P0002';
  end if;
  perform prive.verifier_imprimante_manuelle(f.imprimante_id, f.restaurant_id);
  insert into public.files_impression (restaurant_id, imprimante_id, commande_id, document, contenu,
    cle_unicite, duplicata)
  values (f.restaurant_id, f.imprimante_id, f.commande_id, f.document, f.contenu,
    'reimpression:' || gen_random_uuid(), f.document <> 'test')
  returning id into nouvel_id;
  return nouvel_id;
end;
$$;

-- « À vérifier » : la personne dit si le ticket est sorti ou non.
create or replace function public.resoudre_travail(travail uuid, imprime boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f record;
begin
  select fi.id, fi.restaurant_id, fi.statut into f from public.files_impression fi where fi.id = travail for update;
  if f.id is null or not prive.a_permission(f.restaurant_id, 'materiel.gerer') then
    raise exception 'Impression introuvable' using errcode = 'P0002';
  end if;
  if f.statut not in ('a_verifier', 'erreur') then
    raise exception 'Rien à résoudre pour cette impression' using errcode = '22023';
  end if;
  update public.files_impression set
    statut = case when imprime then 'imprime'::public.statut_impression else 'annule'::public.statut_impression end,
    imprime_le = case when imprime then now() end, maj_le = now()
  where id = travail;
end;
$$;

-- Code d'appairage d'un Print Bridge (10 minutes, usage unique).
create or replace function public.creer_code_appairage_pont(restaurant uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  octets bytea := extensions.gen_random_bytes(8);
  code text := '';
begin
  if not prive.a_permission(restaurant, 'materiel.gerer') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  for i in 0..7 loop
    code := code || substr(alphabet, 1 + get_byte(octets, i) % 32, 1);
  end loop;
  update public.codes_appairage set expire_le = now()
  where codes_appairage.restaurant_id = restaurant and type = 'pont_impression'
    and utilise_le is null and expire_le > now();
  insert into public.codes_appairage (restaurant_id, type, code_hash, expire_le)
  values (restaurant, 'pont_impression', encode(extensions.digest(code, 'sha256'), 'hex'),
    now() + interval '10 minutes');
  return code;
end;
$$;

-- L'appairage vérifie maintenant le type d'appareil attendu (écran ou Print Bridge).
drop function public.utiliser_code_appairage(text, text);
create or replace function public.utiliser_code_appairage(code text, origine text,
  type_attendu public.type_appareil default 'ecran')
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
    and ca.utilise_le is null and ca.expire_le > now() and ca.type = type_attendu
  for update;
  if trouve.id is null then
    insert into public.echecs_appairage (origine) values (source);
    return jsonb_build_object('ok', false, 'message', 'Code invalide ou expiré.');
  end if;
  if not exists (select 1 from public.restaurants r
                 where r.id = trouve.restaurant_id and r.statut in ('actif', 'paiement_en_retard')) then
    return jsonb_build_object('ok', false, 'message', 'Ce restaurant n''est pas disponible.');
  end if;

  if trouve.type = 'pont_impression' then
    insert into public.appareils (restaurant_id, type, nom)
    values (trouve.restaurant_id, 'pont_impression', 'Print Bridge')
    returning id into nouvel_appareil;
  else
    select ec.* into e from public.ecrans ec where ec.id = trouve.ecran_id for update;
    if not prive.ecran_utilisable(e.id) then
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
  end if;
  update public.codes_appairage set utilise_le = now(), appareil_id = nouvel_appareil where id = trouve.id;
  insert into public.journaux_activite (restaurant_id, acteur_type, action, cible_table, cible_id, details)
  values (trouve.restaurant_id, 'systeme', 'appareil.appairage', 'appareils', nouvel_appareil,
    jsonb_build_object('type', trouve.type));

  return jsonb_build_object('ok', true, 'appareil', nouvel_appareil, 'restaurant', trouve.restaurant_id,
    'ecran', trouve.ecran_id, 'ancien_utilisateur', ancien);
end;
$$;

-- -----------------------------------------------------------------------------
-- Droits
-- -----------------------------------------------------------------------------
alter table public.imprimantes enable row level security;
alter table public.regles_impression enable row level security;
alter table public.files_impression enable row level security;

create policy imprimantes_lecture on public.imprimantes for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()) or prive.pont_voit_imprimante(id));
create policy imprimantes_ecriture on public.imprimantes for all to authenticated
  using ((select prive.a_permission(restaurant_id, 'materiel.gerer')))
  with check ((select prive.a_permission(restaurant_id, 'materiel.gerer')));

create policy regles_impression_lecture on public.regles_impression for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
create policy regles_impression_ecriture on public.regles_impression for all to authenticated
  using ((select prive.a_permission(restaurant_id, 'materiel.gerer')))
  with check ((select prive.a_permission(restaurant_id, 'materiel.gerer')));

create policy files_impression_lecture on public.files_impression for select to authenticated
  using ((select prive.a_permission(restaurant_id, 'materiel.gerer'))
    or (select prive.a_permission(restaurant_id, 'commandes.creer'))
    or prive.pont_voit_imprimante(imprimante_id));

revoke all on public.imprimantes, public.regles_impression, public.files_impression from anon, authenticated;
grant select, delete on public.imprimantes to authenticated;
grant insert (restaurant_id, nom, usage, connexion, adresse_ip, port, nom_systeme, largeur_mm, langage, pont_id,
  impression_auto, actif) on public.imprimantes to authenticated;
grant update (nom, usage, connexion, adresse_ip, port, nom_systeme, largeur_mm, langage, pont_id,
  impression_auto, actif) on public.imprimantes to authenticated;
grant select, delete on public.regles_impression to authenticated;
grant insert (restaurant_id, imprimante_id, document, declencheur, poste_id, categorie_id, copies, actif)
  on public.regles_impression to authenticated;
grant update (copies, actif) on public.regles_impression to authenticated;
grant select on public.files_impression to authenticated;
grant select, insert, update, delete on public.imprimantes, public.regles_impression, public.files_impression
  to service_role;

revoke execute on function prive.verifier_imprimante() from public;
revoke execute on function prive.verifier_regle_impression() from public;
revoke execute on function prive.imprimante_utilisable(uuid) from public;
revoke execute on function prive.contenu_bon(uuid, public.document_impression, uuid, uuid) from public;
revoke execute on function prive.creer_travaux(uuid, public.declencheur_impression) from public;
revoke execute on function prive.imprimer_apres_evenement() from public;
revoke execute on function prive.pont_courant() from public;
revoke execute on function prive.pont_voit_imprimante(uuid) from public;
revoke execute on function prive.verifier_imprimante_manuelle(uuid, uuid) from public;
grant execute on function prive.pont_courant() to authenticated;
grant execute on function prive.pont_voit_imprimante(uuid) to authenticated;

revoke execute on function public.pont_demarrage() from public, anon;
revoke execute on function public.pont_travaux() from public, anon;
revoke execute on function public.reserver_travail(uuid) from public, anon;
revoke execute on function public.terminer_travail(uuid, boolean, text) from public, anon;
revoke execute on function public.imprimer_test(uuid) from public, anon;
revoke execute on function public.imprimer_document(uuid, uuid, public.document_impression) from public, anon;
revoke execute on function public.imprimer_ticket_caisse(uuid, uuid) from public, anon;
revoke execute on function public.reimprimer_travail(uuid) from public, anon;
revoke execute on function public.resoudre_travail(uuid, boolean) from public, anon;
revoke execute on function public.creer_code_appairage_pont(uuid) from public, anon;
revoke execute on function public.utiliser_code_appairage(text, text, public.type_appareil) from public, anon, authenticated;
grant execute on function public.pont_demarrage() to authenticated;
grant execute on function public.pont_travaux() to authenticated;
grant execute on function public.reserver_travail(uuid) to authenticated;
grant execute on function public.terminer_travail(uuid, boolean, text) to authenticated;
grant execute on function public.imprimer_test(uuid) to authenticated;
grant execute on function public.imprimer_document(uuid, uuid, public.document_impression) to authenticated;
grant execute on function public.imprimer_ticket_caisse(uuid, uuid) to authenticated;
grant execute on function public.reimprimer_travail(uuid) to authenticated;
grant execute on function public.resoudre_travail(uuid, boolean) to authenticated;
grant execute on function public.creer_code_appairage_pont(uuid) to authenticated;
grant execute on function public.utiliser_code_appairage(text, text, public.type_appareil) to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.files_impression;
  end if;
end;
$$;

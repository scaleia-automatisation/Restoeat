-- =============================================================================
-- Bloc B16b : caisses nommées, sessions de caisse par employé, code employé,
-- commandes impayées clôturées à la main, responsables et envoi du chiffre du jour,
-- chiffre d'affaires par jour, semaine et mois.
-- Demande du fondateur du 8 décembre 2026 (docs/BUSINESS_RULES.md, R9.12 à R9.17).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Code employé : attribué par le responsable, unique dans le restaurant (R9.12).
-- Il signe les actions sensibles : ouverture et clôture de caisse, commande impayée.
-- -----------------------------------------------------------------------------
alter table public.employes add column code_pin_empreinte text;
create unique index employes_code_unique on public.employes (restaurant_id, code_pin_empreinte)
  where code_pin_empreinte is not null;

create or replace function prive.empreinte_code(restaurant uuid, code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(extensions.digest('code:' || restaurant::text || ':' || code, 'sha256'), 'hex');
$$;

create or replace function prive.enregistrer_code(employe uuid, code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  restaurant uuid;
begin
  if code !~ '^[0-9]{4,6}$' then
    raise exception 'Le code doit contenir 4 à 6 chiffres' using errcode = '22023';
  end if;
  select e.restaurant_id into restaurant from public.employes e where e.id = employe;
  if exists (select 1 from public.employes e where e.restaurant_id = restaurant and e.id <> employe
             and e.code_pin_empreinte = prive.empreinte_code(restaurant, code)) then
    raise exception 'Ce code est déjà attribué à un autre employé' using errcode = '22023';
  end if;
  update public.employes set
    code_pin_hash = extensions.crypt(code, extensions.gen_salt('bf', 8)),
    code_pin_empreinte = prive.empreinte_code(restaurant, code)
  where id = employe;
end;
$$;

-- Le responsable attribue le code à la création de l'employé ou plus tard.
create or replace function public.attribuer_code_employe(employe uuid, code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  e record;
begin
  select em.id, em.restaurant_id into e from public.employes em where em.id = employe and em.actif;
  if e.id is null or not prive.a_permission(e.restaurant_id, 'employes.gerer') then
    raise exception 'Vous n''avez pas le droit de gérer l''équipe' using errcode = '42501';
  end if;
  perform prive.enregistrer_code(employe, code);
  insert into public.journaux_activite (restaurant_id, acteur_type, acteur_id, action, cible_table, cible_id)
  values (e.restaurant_id, 'utilisateur', (select auth.uid()), 'employe.code_attribue', 'employes', employe);
end;
$$;

-- L'employé peut toujours changer son propre code (B5), qui reste unique.
create or replace function public.definir_mon_code_pin(restaurant uuid, code_pin text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  employe uuid;
begin
  select e.id into employe from public.employes e
  where e.restaurant_id = restaurant and e.utilisateur_id = (select auth.uid()) and e.actif;
  if employe is null then
    raise exception 'Vous ne faites pas partie de ce restaurant' using errcode = '42501';
  end if;
  perform prive.enregistrer_code(employe, code_pin);
end;
$$;

-- Signature d'une action par le code de l'employé connecté. Renvoie l'employé, ou null si le code
-- est faux (l'essai est compté : 5 erreurs en 15 minutes bloquent le code).
create or replace function prive.signer(restaurant uuid, code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  e record;
  cle text;
  correct boolean;
begin
  select em.id, em.code_pin_hash into e from public.employes em
  where em.restaurant_id = restaurant and em.utilisateur_id = (select auth.uid()) and em.actif;
  if e.id is null then
    raise exception 'Vous ne faites pas partie de ce restaurant' using errcode = '42501';
  end if;
  if e.code_pin_hash is null then
    raise exception 'Aucun code employé : demandez à votre responsable de vous en attribuer un'
      using errcode = '22023';
  end if;
  cle := encode(extensions.digest('pin:' || e.id::text, 'sha256'), 'hex');
  if (select count(*) from public.tentatives_connexion
      where cle_empreinte = cle and not reussie and cree_le > now() - interval '15 minutes') >= 5 then
    raise exception 'Trop d''essais : code bloqué pendant 15 minutes' using errcode = 'P0001';
  end if;
  correct := extensions.crypt(coalesce(code, ''), e.code_pin_hash) = e.code_pin_hash;
  insert into public.tentatives_connexion (cle_empreinte, reussie) values (cle, correct);
  return case when correct then e.id end;
end;
$$;

-- -----------------------------------------------------------------------------
-- Caisses et sessions (R9.13, R9.14)
-- -----------------------------------------------------------------------------
create table public.caisses (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  nom text not null check (char_length(btrim(nom)) between 1 and 40),
  fond_defaut integer not null default 0 check (fond_defaut >= 0),
  actif boolean not null default true,
  cree_le timestamptz not null default now(),
  unique (restaurant_id, id)
);
create unique index caisses_nom on public.caisses (restaurant_id, lower(nom));

create table public.sessions_caisse (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null,
  caisse_id uuid not null,
  employe_id uuid not null references public.employes (id) on delete restrict,
  utilisateur_id uuid references public.utilisateurs (id) on delete set null,
  jour date not null,
  fond_initial integer not null default 0 check (fond_initial >= 0),
  ouverte_le timestamptz not null default now(),
  fermee_le timestamptz,
  fermee_par uuid references public.employes (id) on delete set null,
  -- Par moyen de paiement : { moyen_id: { libelle, attendu, compte, ecart } } figé à la clôture.
  etat jsonb,
  ecart_total integer,
  commentaire text check (char_length(commentaire) <= 500),
  foreign key (restaurant_id, caisse_id) references public.caisses (restaurant_id, id) on delete restrict,
  check ((fermee_le is null) = (etat is null)),
  unique (restaurant_id, id)
);
create unique index sessions_caisse_ouverte on public.sessions_caisse (caisse_id) where fermee_le is null;
create unique index sessions_employe_ouverte on public.sessions_caisse (employe_id) where fermee_le is null;
create index sessions_caisse_jour on public.sessions_caisse (restaurant_id, jour);

alter table public.encaissements add column session_id uuid;
alter table public.encaissements add constraint encaissements_session
  foreign key (restaurant_id, session_id) references public.sessions_caisse (restaurant_id, id);
alter table public.remboursements add column session_id uuid;
alter table public.remboursements add constraint remboursements_session
  foreign key (restaurant_id, session_id) references public.sessions_caisse (restaurant_id, id);
create index encaissements_session on public.encaissements (session_id) where session_id is not null;
create index remboursements_session on public.remboursements (session_id) where session_id is not null;

-- Chaque encaissement est rattaché à la caisse ouverte de l'employé qui encaisse.
-- Dès qu'une caisse existe, il faut avoir ouvert la sienne pour encaisser (R9.13).
create or replace function prive.rattacher_session()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  session uuid;
begin
  select s.id into session from public.sessions_caisse s
  join public.employes e on e.id = s.employe_id
  where s.restaurant_id = new.restaurant_id and s.fermee_le is null
    and e.utilisateur_id = (select auth.uid());
  if session is null and exists (select 1 from public.caisses c
                                 where c.restaurant_id = new.restaurant_id and c.actif) then
    raise exception 'Ouvrez votre caisse avant d''encaisser' using errcode = '22023';
  end if;
  new.session_id := session;
  return new;
end;
$$;

create trigger encaissements_session before insert on public.encaissements
  for each row execute function prive.rattacher_session();
create trigger remboursements_session before insert on public.remboursements
  for each row execute function prive.rattacher_session();

-- État d'une session : par moyen de paiement, ce qui a été encaissé et remboursé ;
-- le fond de caisse s'ajoute aux espèces attendues.
create or replace function prive.etat_session(session uuid)
returns table (moyen_id uuid, code text, libelle text, encaisse bigint, rembourse bigint, attendu bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select mp.id, mp.code::text, mp.libelle,
    coalesce((select sum(e.montant) from public.encaissements e
              where e.session_id = session and e.moyen_paiement_id = mp.id), 0)::bigint,
    coalesce((select sum(r.montant) from public.remboursements r
              where r.session_id = session and r.moyen_paiement_id = mp.id), 0)::bigint,
    (coalesce((select sum(e.montant) from public.encaissements e
               where e.session_id = session and e.moyen_paiement_id = mp.id), 0)
     - coalesce((select sum(r.montant) from public.remboursements r
                 where r.session_id = session and r.moyen_paiement_id = mp.id), 0)
     + case when mp.code = 'especes' then s.fond_initial else 0 end)::bigint
  from public.sessions_caisse s
  join public.moyens_paiement mp on mp.restaurant_id = s.restaurant_id
  where s.id = session
    and (mp.actif or exists (select 1 from public.encaissements e where e.session_id = session
                                                                 and e.moyen_paiement_id = mp.id))
  order by mp.position;
$$;

create or replace function public.ouvrir_session_caisse(caisse uuid, fond integer, code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  employe uuid;
  nouvel_id uuid;
begin
  select ca.id, ca.restaurant_id, ca.nom, ca.actif into c from public.caisses ca where ca.id = caisse;
  if c.id is null or not prive.a_permission(c.restaurant_id, 'encaissements.enregistrer') then
    raise exception 'Vous n''avez pas le droit d''ouvrir une caisse' using errcode = '42501';
  end if;
  if not c.actif then
    raise exception 'Cette caisse est désactivée' using errcode = '22023';
  end if;
  if fond is null or fond < 0 then
    raise exception 'Fond de caisse invalide' using errcode = '22023';
  end if;
  employe := prive.signer(c.restaurant_id, code);
  if employe is null then
    return jsonb_build_object('ok', false, 'message', 'Code employé incorrect.');
  end if;
  if exists (select 1 from public.sessions_caisse s where s.employe_id = employe and s.fermee_le is null) then
    raise exception 'Vous avez déjà une caisse ouverte : clôturez-la d''abord' using errcode = '22023';
  end if;
  if exists (select 1 from public.sessions_caisse s where s.caisse_id = caisse and s.fermee_le is null) then
    raise exception 'Cette caisse est déjà ouverte par un autre employé' using errcode = '22023';
  end if;
  insert into public.sessions_caisse (restaurant_id, caisse_id, employe_id, utilisateur_id, jour, fond_initial)
  values (c.restaurant_id, caisse, employe, (select auth.uid()), public.jour_service(c.restaurant_id), fond)
  returning id into nouvel_id;
  insert into public.journaux_activite (restaurant_id, acteur_type, acteur_id, action, cible_table, cible_id, details)
  values (c.restaurant_id, 'utilisateur', (select auth.uid()), 'caisse.ouverture', 'sessions_caisse', nouvel_id,
    jsonb_build_object('caisse', c.nom, 'fond', fond));
  return jsonb_build_object('ok', true, 'session', nouvel_id);
end;
$$;

-- Clôture : l'employé saisit ce qu'il a compté par moyen de paiement ; l'écart est figé (R9.14).
-- Sa propre caisse, ou celle d'un autre avec le droit « Clôturer la caisse ».
create or replace function public.cloturer_session_caisse(session uuid, comptes jsonb, commentaire text, code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
  employe uuid;
  etat_final jsonb := '{}'::jsonb;
  ligne record;
  compte bigint;
  total_ecart bigint := 0;
begin
  select se.*, e.utilisateur_id as titulaire into s from public.sessions_caisse se
  join public.employes e on e.id = se.employe_id where se.id = session for update of se;
  if s.id is null or not (s.titulaire = (select auth.uid()) or prive.a_permission(s.restaurant_id, 'caisse.cloturer')) then
    raise exception 'Vous ne pouvez pas clôturer cette caisse' using errcode = '42501';
  end if;
  if s.fermee_le is not null then
    raise exception 'Cette caisse est déjà clôturée' using errcode = '22023';
  end if;
  if comptes is null or jsonb_typeof(comptes) <> 'object' then
    raise exception 'Indiquez les montants comptés' using errcode = '22023';
  end if;
  if char_length(coalesce(commentaire, '')) > 500 then
    raise exception 'Commentaire trop long' using errcode = '22023';
  end if;
  employe := prive.signer(s.restaurant_id, code);
  if employe is null then
    return jsonb_build_object('ok', false, 'message', 'Code employé incorrect.');
  end if;
  for ligne in select * from prive.etat_session(session) loop
    compte := case when comptes ? ligne.moyen_id::text and (comptes ->> ligne.moyen_id::text) ~ '^[0-9]{1,12}$'
                   then (comptes ->> ligne.moyen_id::text)::bigint end;
    if compte is null then
      raise exception 'Montant compté manquant pour %', ligne.libelle using errcode = '22023';
    end if;
    etat_final := etat_final || jsonb_build_object(ligne.moyen_id::text, jsonb_build_object(
      'libelle', ligne.libelle, 'code', ligne.code, 'encaisse', ligne.encaisse, 'rembourse', ligne.rembourse,
      'attendu', ligne.attendu, 'compte', compte, 'ecart', compte - ligne.attendu));
    total_ecart := total_ecart + (compte - ligne.attendu);
  end loop;
  update public.sessions_caisse set fermee_le = now(), fermee_par = employe, etat = etat_final,
    ecart_total = total_ecart, commentaire = nullif(btrim(cloturer_session_caisse.commentaire), '')
  where id = session;
  insert into public.journaux_activite (restaurant_id, acteur_type, acteur_id, action, cible_table, cible_id, details)
  values (s.restaurant_id, 'utilisateur', (select auth.uid()), 'caisse.cloture', 'sessions_caisse', session,
    jsonb_build_object('ecart', total_ecart));
  return jsonb_build_object('ok', true, 'ecart', total_ecart, 'etat', etat_final);
end;
$$;

-- État en cours d'une session ouverte (pour l'écran de clôture).
create or replace function public.etat_session_caisse(session uuid)
returns table (moyen_id uuid, code text, libelle text, encaisse bigint, rembourse bigint, attendu bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  restaurant uuid;
  titulaire uuid;
begin
  select s.restaurant_id, e.utilisateur_id into restaurant, titulaire from public.sessions_caisse s
  join public.employes e on e.id = s.employe_id where s.id = session;
  if restaurant is null or not (titulaire = (select auth.uid()) or prive.a_permission(restaurant, 'caisse.cloturer')) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  return query select * from prive.etat_session(session);
end;
$$;

-- Caisse globale d'une journée : toutes les sessions, par caisse et par moyen (R9.15).
create or replace function public.caisse_globale(restaurant uuid, jour date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  journee date := coalesce(jour, public.jour_service(restaurant));
  debut timestamptz;
begin
  if not prive.a_permission(restaurant, 'caisse.cloturer') then
    raise exception 'Vous n''avez pas le droit de voir la caisse globale' using errcode = '42501';
  end if;
  select (journee + r.heure_debut_journee) at time zone r.fuseau_horaire into debut
  from public.restaurants r where r.id = restaurant;
  return jsonb_build_object(
    'jour', journee,
    'sessions', coalesce((select jsonb_agg(jsonb_build_object(
        'id', s.id, 'caisse', c.nom, 'employe', trim(u.prenom || ' ' || coalesce(u.nom, '')),
        'ouverte_le', s.ouverte_le, 'fermee_le', s.fermee_le, 'fond', s.fond_initial,
        'ecart', s.ecart_total, 'commentaire', s.commentaire,
        'total', (select coalesce(sum(es.encaisse - es.rembourse), 0) from prive.etat_session(s.id) es))
        order by s.ouverte_le)
      from public.sessions_caisse s
      join public.caisses c on c.id = s.caisse_id
      join public.employes e on e.id = s.employe_id
      join public.utilisateurs u on u.id = e.utilisateur_id
      where s.restaurant_id = restaurant and s.jour = journee), '[]'::jsonb),
    'moyens', coalesce((select jsonb_agg(jsonb_build_object('libelle', t.libelle, 'total', t.total) order by t.position)
      from (select mp.libelle, mp.position,
              coalesce((select sum(e.montant) from public.encaissements e where e.moyen_paiement_id = mp.id
                        and e.enregistre_le >= debut and e.enregistre_le < debut + interval '1 day'), 0)
              - coalesce((select sum(r.montant) from public.remboursements r where r.moyen_paiement_id = mp.id
                          and r.le >= debut and r.le < debut + interval '1 day'), 0) as total
            from public.moyens_paiement mp where mp.restaurant_id = restaurant) t
      where t.total <> 0), '[]'::jsonb),
    'total', (select coalesce(sum(e.montant), 0) from public.encaissements e where e.restaurant_id = restaurant
              and e.enregistre_le >= debut and e.enregistre_le < debut + interval '1 day')
           - (select coalesce(sum(r.montant), 0) from public.remboursements r where r.restaurant_id = restaurant
              and r.le >= debut and r.le < debut + interval '1 day'),
    'commandes', (select count(*) from public.commandes co where co.restaurant_id = restaurant
                  and co.jour_service = journee and co.statut <> 'annulee' and not co.test),
    'impayees', (select count(*) from public.commandes co where co.restaurant_id = restaurant
                 and co.jour_service = journee and co.statut <> 'annulee' and not co.test
                 and co.statut_paiement in ('non_payee', 'partiellement_payee')));
end;
$$;

-- -----------------------------------------------------------------------------
-- Commande impayée clôturée à la main : annulée, commentaire, signée (R9.16).
-- Possible même après le service ; rien ne doit avoir été encaissé.
-- -----------------------------------------------------------------------------
create or replace function public.cloturer_commande_impayee(commande uuid, commentaire text, code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  employe uuid;
  texte text := btrim(coalesce(commentaire, ''));
begin
  select co.id, co.restaurant_id, co.statut, co.montant_paye, co.montant_rembourse into c
  from public.commandes co where co.id = commande for update;
  if c.id is null or not prive.a_permission(c.restaurant_id, 'commandes.creer') then
    raise exception 'Commande introuvable' using errcode = 'P0002';
  end if;
  if not prive.a_permission(c.restaurant_id, 'commandes.annuler') then
    raise exception 'Vous n''avez pas le droit d''annuler une commande' using errcode = '42501';
  end if;
  if c.statut = 'annulee' then
    raise exception 'Cette commande est déjà annulée' using errcode = '22023';
  end if;
  if c.montant_paye - c.montant_rembourse <> 0 then
    raise exception 'Une partie a été encaissée : annulez ou remboursez l''encaissement d''abord'
      using errcode = '22023';
  end if;
  if char_length(texte) > 200 then
    raise exception 'Commentaire trop long (200 caractères)' using errcode = '22023';
  end if;
  employe := prive.signer(c.restaurant_id, code);
  if employe is null then
    return jsonb_build_object('ok', false, 'message', 'Code employé incorrect.');
  end if;
  update public.commandes set statut = 'annulee', annulee_le = now(),
    motif_annulation = 'Non payée' || case when texte <> '' then ' : ' || texte else '' end
  where id = commande;
  update public.lignes_commande set statut = 'annulee' where commande_id = commande and statut <> 'annulee';
  insert into public.historique_commandes (restaurant_id, commande_id, evenement, ancien, nouveau)
  values (c.restaurant_id, commande, 'impayee', c.statut::text, nullif(texte, ''));
  return jsonb_build_object('ok', true);
end;
$$;

-- -----------------------------------------------------------------------------
-- Responsables qui reçoivent le chiffre du jour (R9.17)
-- -----------------------------------------------------------------------------
create table public.responsables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  prenom text not null check (char_length(btrim(prenom)) between 1 and 60),
  nom text not null default '' check (char_length(nom) <= 60),
  email text check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  whatsapp text check (whatsapp ~ '^\+[1-9][0-9]{6,14}$'),
  actif boolean not null default true,
  cree_le timestamptz not null default now(),
  check (email is not null or whatsapp is not null)
);
create index responsables_restaurant on public.responsables (restaurant_id);

create table public.envois_rapports (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  responsable_id uuid references public.responsables (id) on delete set null,
  canal text not null check (canal in ('email', 'whatsapp')),
  jour date not null,
  portee text not null check (char_length(portee) <= 80),
  envoye_par uuid references public.utilisateurs (id) on delete set null default auth.uid(),
  envoye_le timestamptz not null default now()
);
create index envois_rapports_restaurant on public.envois_rapports (restaurant_id, envoye_le desc);

-- -----------------------------------------------------------------------------
-- Chiffre d'affaires par jour, semaine ou mois (encaissé, net des remboursements)
-- -----------------------------------------------------------------------------
create or replace function public.chiffre_affaires(restaurant uuid, granularite text, debut date, fin date)
returns table (periode date, encaisse bigint, rembourse bigint, net bigint, tickets integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r record;
begin
  if not (prive.a_permission(restaurant, 'caisse.cloturer') or prive.a_permission(restaurant, 'statistiques.voir')) then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if granularite not in ('day', 'week', 'month') or debut is null or fin is null or fin < debut
     or fin - debut > 800 then
    raise exception 'Période invalide' using errcode = '22023';
  end if;
  select re.fuseau_horaire, re.heure_debut_journee into r from public.restaurants re where re.id = restaurant;
  return query
  with mouvements as (
    select ((e.enregistre_le at time zone r.fuseau_horaire) - r.heure_debut_journee)::date as jour,
           e.montant::bigint as encaisse, 0::bigint as rembourse
    from public.encaissements e where e.restaurant_id = restaurant
      and e.enregistre_le >= ((debut + r.heure_debut_journee) at time zone r.fuseau_horaire)
      and e.enregistre_le < ((fin + 1 + r.heure_debut_journee) at time zone r.fuseau_horaire)
    union all
    select ((rb.le at time zone r.fuseau_horaire) - r.heure_debut_journee)::date, 0, rb.montant
    from public.remboursements rb where rb.restaurant_id = restaurant
      and rb.le >= ((debut + r.heure_debut_journee) at time zone r.fuseau_horaire)
      and rb.le < ((fin + 1 + r.heure_debut_journee) at time zone r.fuseau_horaire)
  ),
  tickets as (
    select ((t.emis_le at time zone r.fuseau_horaire) - r.heure_debut_journee)::date as jour
    from public.tickets t where t.restaurant_id = restaurant and t.type = 'ticket'
      and t.emis_le >= ((debut + r.heure_debut_journee) at time zone r.fuseau_horaire)
      and t.emis_le < ((fin + 1 + r.heure_debut_journee) at time zone r.fuseau_horaire)
  ),
  periodes as (
    select distinct date_trunc(granularite, g)::date as p
    from generate_series(debut, fin, interval '1 day') g
  )
  select pe.p,
    coalesce((select sum(m.encaisse) from mouvements m where date_trunc(granularite, m.jour)::date = pe.p), 0)::bigint,
    coalesce((select sum(m.rembourse) from mouvements m where date_trunc(granularite, m.jour)::date = pe.p), 0)::bigint,
    coalesce((select sum(m.encaisse - m.rembourse) from mouvements m
              where date_trunc(granularite, m.jour)::date = pe.p), 0)::bigint,
    (select count(*) from tickets t where date_trunc(granularite, t.jour)::date = pe.p)::integer
  from periodes pe
  order by pe.p;
end;
$$;

-- -----------------------------------------------------------------------------
-- Droits
-- -----------------------------------------------------------------------------
alter table public.caisses enable row level security;
alter table public.sessions_caisse enable row level security;
alter table public.responsables enable row level security;
alter table public.envois_rapports enable row level security;

create policy caisses_lecture on public.caisses for select to authenticated
  using ((select prive.voit_caisse(restaurant_id)));
create policy caisses_ecriture on public.caisses for all to authenticated
  using ((select prive.a_permission(restaurant_id, 'caisse.cloturer')))
  with check ((select prive.a_permission(restaurant_id, 'caisse.cloturer')));

create policy sessions_caisse_lecture on public.sessions_caisse for select to authenticated
  using ((select prive.a_permission(restaurant_id, 'caisse.cloturer'))
    or utilisateur_id = (select auth.uid()));

create policy responsables_lecture on public.responsables for select to authenticated
  using ((select prive.a_permission(restaurant_id, 'caisse.cloturer'))
    or (select prive.a_permission(restaurant_id, 'parametres.modifier')));
create policy responsables_ecriture on public.responsables for all to authenticated
  using ((select prive.a_permission(restaurant_id, 'parametres.modifier')))
  with check ((select prive.a_permission(restaurant_id, 'parametres.modifier')));

create policy envois_rapports_lecture on public.envois_rapports for select to authenticated
  using ((select prive.a_permission(restaurant_id, 'caisse.cloturer')));
create policy envois_rapports_ajout on public.envois_rapports for insert to authenticated
  with check ((select prive.a_permission(restaurant_id, 'caisse.cloturer')));

revoke all on public.caisses, public.sessions_caisse, public.responsables, public.envois_rapports
  from anon, authenticated;
grant select, delete on public.caisses to authenticated;
grant insert (restaurant_id, nom, fond_defaut, actif) on public.caisses to authenticated;
grant update (nom, fond_defaut, actif) on public.caisses to authenticated;
grant select on public.sessions_caisse to authenticated;
grant select, delete on public.responsables to authenticated;
grant insert (restaurant_id, prenom, nom, email, whatsapp, actif) on public.responsables to authenticated;
grant update (prenom, nom, email, whatsapp, actif) on public.responsables to authenticated;
grant select on public.envois_rapports to authenticated;
grant insert (restaurant_id, responsable_id, canal, jour, portee) on public.envois_rapports to authenticated;
grant select, insert, update, delete on public.caisses, public.sessions_caisse, public.responsables,
  public.envois_rapports to service_role;

revoke execute on function prive.empreinte_code(uuid, text) from public;
revoke execute on function prive.enregistrer_code(uuid, text) from public;
revoke execute on function prive.signer(uuid, text) from public;
revoke execute on function prive.rattacher_session() from public;
revoke execute on function prive.etat_session(uuid) from public;
revoke execute on function public.attribuer_code_employe(uuid, text) from public, anon;
revoke execute on function public.ouvrir_session_caisse(uuid, integer, text) from public, anon;
revoke execute on function public.cloturer_session_caisse(uuid, jsonb, text, text) from public, anon;
revoke execute on function public.etat_session_caisse(uuid) from public, anon;
revoke execute on function public.caisse_globale(uuid, date) from public, anon;
revoke execute on function public.cloturer_commande_impayee(uuid, text, text) from public, anon;
revoke execute on function public.chiffre_affaires(uuid, text, date, date) from public, anon;
grant execute on function public.attribuer_code_employe(uuid, text) to authenticated;
grant execute on function public.ouvrir_session_caisse(uuid, integer, text) to authenticated;
grant execute on function public.cloturer_session_caisse(uuid, jsonb, text, text) to authenticated;
grant execute on function public.etat_session_caisse(uuid) to authenticated;
grant execute on function public.caisse_globale(uuid, date) to authenticated;
grant execute on function public.cloturer_commande_impayee(uuid, text, text) to authenticated;
grant execute on function public.chiffre_affaires(uuid, text, date, date) to authenticated;

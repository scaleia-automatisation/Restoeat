-- =============================================================================
-- B25 : pages légales, consentements et droits RGPD
-- - Informations légales de l'éditeur (paramètre de plateforme, lisible par tous).
-- - Acceptation des CGU enregistrée à l'inscription (version et date).
-- - Demandes RGPD (accès, rectification, effacement, opposition, portabilité),
--   suivies par le Super Admin.
-- - Export « mes données » et suppression de compte par l'utilisateur lui-même.
--   Les écritures de caisse sont inaltérables : le compte n'est pas effacé de la
--   base mais anonymisé (le serveur neutralise ensuite la connexion).
-- - Purge des données dont la durée de conservation est dépassée.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Profils : CGU acceptées et suppression
-- -----------------------------------------------------------------------------
alter table public.utilisateurs
  add column cgu_version text check (char_length(cgu_version) <= 20),
  add column cgu_acceptees_le timestamptz,
  add column supprime_le timestamptz;

-- Le profil reprend la version des CGU acceptée à l'inscription (cochée dans le formulaire).
create or replace function prive.creer_profil_utilisateur()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  version text := nullif(left(coalesce(new.raw_user_meta_data ->> 'cgu_version', ''), 20), '');
begin
  insert into public.utilisateurs (id, prenom, nom, type, cgu_version, cgu_acceptees_le)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'prenom', ''), 80),
    left(coalesce(new.raw_user_meta_data ->> 'nom', ''), 80),
    -- Le type « client » peut être demandé à l'inscription ; « appareil » est réservé au serveur.
    case when new.raw_user_meta_data ->> 'type' = 'client' then 'client'::public.type_utilisateur
         else 'personnel'::public.type_utilisateur end,
    version,
    case when version is null then null else now() end
  );
  return new;
end;
$$;

-- Acceptation d'une nouvelle version des CGU (comptes créés avant, ou CGU mises à jour).
create or replace function public.accepter_cgu(version text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  if version is null or version !~ '^[0-9]{4}-[0-9]{2}(-[0-9]{2})?$' then
    raise exception 'Version des CGU invalide' using errcode = '22023';
  end if;
  update public.utilisateurs set cgu_version = version, cgu_acceptees_le = now()
  where id = (select auth.uid());
end;
$$;

-- -----------------------------------------------------------------------------
-- Informations légales de l'éditeur (mentions légales, CGU, CGV)
-- -----------------------------------------------------------------------------
insert into public.parametres_plateforme (cle, valeur) values
  ('informations_legales', jsonb_build_object(
    'raison_sociale', 'Restoeat',
    'forme_juridique', null,
    'capital', null,
    'siege', null,
    'registre', null,
    'identifiant_fiscal', null,
    'directeur_publication', null,
    'email_contact', null,
    'email_donnees', null,
    'hebergeur', 'Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, États-Unis',
    'hebergeur_donnees', 'Supabase Inc., 970 Toa Payoh North #07-04, Singapour 318992 (serveurs en Europe)'
  ))
on conflict (cle) do nothing;

create or replace function public.informations_legales()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select valeur from public.parametres_plateforme where cle = 'informations_legales'), '{}'::jsonb)
    || jsonb_build_object('contact_support',
         (select valeur from public.parametres_plateforme where cle = 'contact_support'));
$$;

-- -----------------------------------------------------------------------------
-- Demandes RGPD
-- -----------------------------------------------------------------------------
create type public.type_demande_rgpd as enum
  ('acces', 'rectification', 'effacement', 'opposition', 'portabilite', 'autre');
create type public.statut_demande_rgpd as enum ('recue', 'en_cours', 'traitee', 'refusee');

create table public.demandes_rgpd (
  id uuid primary key default gen_random_uuid(),
  utilisateur_id uuid references public.utilisateurs (id) on delete set null,
  email text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  type public.type_demande_rgpd not null,
  message text not null check (char_length(message) between 1 and 2000),
  statut public.statut_demande_rgpd not null default 'recue',
  reponse text check (char_length(reponse) <= 2000),
  cree_le timestamptz not null default now(),
  traitee_le timestamptz,
  traitee_par uuid references public.utilisateurs (id) on delete set null
);
create index demandes_rgpd_statut on public.demandes_rgpd (statut, cree_le);
create index demandes_rgpd_email on public.demandes_rgpd (email, cree_le);
create index demandes_rgpd_utilisateur on public.demandes_rgpd (utilisateur_id);

alter table public.demandes_rgpd enable row level security;
-- Lecture de ses propres demandes ; le Super Admin voit tout. Écritures par fonctions seulement.
create policy demandes_rgpd_lecture on public.demandes_rgpd for select to authenticated
  using (utilisateur_id = (select auth.uid()) or (select prive.est_super_admin()));
revoke all on public.demandes_rgpd from anon, authenticated;
grant select on public.demandes_rgpd to authenticated;

-- Dépôt d'une demande, connecté ou non (le formulaire public demande l'e-mail).
-- Au plus 3 demandes par adresse e-mail et par jour.
create or replace function public.deposer_demande_rgpd(type_demande text, message text, email text default null)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  moi uuid := (select auth.uid());
  adresse text;
  nouvelle uuid;
begin
  if moi is not null then
    select lower(au.email) into adresse from auth.users au where au.id = moi;
  end if;
  adresse := coalesce(adresse, lower(trim(email)));
  if adresse is null or adresse !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(adresse) > 254 then
    raise exception 'Adresse e-mail invalide' using errcode = '22023';
  end if;
  if type_demande is null or type_demande not in ('acces', 'rectification', 'effacement', 'opposition', 'portabilite', 'autre') then
    raise exception 'Type de demande invalide' using errcode = '22023';
  end if;
  if message is null or char_length(trim(message)) = 0 or char_length(message) > 2000 then
    raise exception 'Décrivez votre demande (2 000 caractères au plus)' using errcode = '22023';
  end if;
  if (select count(*) from public.demandes_rgpd d
      where d.email = adresse and d.cree_le > now() - interval '1 day') >= 3 then
    raise exception 'Trop de demandes aujourd''hui. Réessayez demain.' using errcode = '54000';
  end if;
  insert into public.demandes_rgpd (utilisateur_id, email, type, message)
  values (moi, adresse, type_demande::public.type_demande_rgpd, trim(message))
  returning id into nouvelle;
  insert into public.journaux_activite (acteur_id, acteur_type, action, cible_table, cible_id, details)
  values (moi, 'utilisateur', 'rgpd.demande_deposee', 'demandes_rgpd', nouvelle,
    jsonb_build_object('type', type_demande));
  return nouvelle;
end;
$$;

-- Traitement d'une demande par le Super Admin (journalisé).
create or replace function public.admin_traiter_demande_rgpd(demande uuid, statut text, reponse text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not prive.est_super_admin() then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if statut is null or statut not in ('en_cours', 'traitee', 'refusee') then
    raise exception 'Statut invalide' using errcode = '22023';
  end if;
  if statut = 'refusee' and coalesce(trim(reponse), '') = '' then
    raise exception 'Expliquez le motif du refus' using errcode = '22023';
  end if;
  update public.demandes_rgpd d set
    statut = admin_traiter_demande_rgpd.statut::public.statut_demande_rgpd,
    reponse = nullif(trim(admin_traiter_demande_rgpd.reponse), ''),
    traitee_le = case when admin_traiter_demande_rgpd.statut = 'en_cours' then null else now() end,
    traitee_par = (select auth.uid())
  where d.id = demande;
  if not found then
    raise exception 'Demande introuvable' using errcode = 'P0002';
  end if;
  insert into public.journaux_activite (acteur_id, acteur_type, action, cible_table, cible_id, details)
  values ((select auth.uid()), 'super_admin', 'rgpd.demande_traitee', 'demandes_rgpd', demande,
    jsonb_build_object('statut', statut));
end;
$$;

-- -----------------------------------------------------------------------------
-- Export « mes données » (droit d'accès et de portabilité)
-- -----------------------------------------------------------------------------
create or replace function public.mes_donnees()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  moi uuid := (select auth.uid());
begin
  if moi is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'exporte_le', now(),
    'compte', (select jsonb_build_object('email', au.email, 'cree_le', u.cree_le, 'prenom', u.prenom,
        'nom', u.nom, 'telephone', u.telephone, 'identifiant', u.identifiant, 'type', u.type,
        'cgu_version', u.cgu_version, 'cgu_acceptees_le', u.cgu_acceptees_le)
      from public.utilisateurs u join auth.users au on au.id = u.id where u.id = moi),
    'roles_plateforme', coalesce((select jsonb_agg(jsonb_build_object('role', ur.role, 'depuis', ur.cree_le))
      from public.utilisateurs_roles ur where ur.utilisateur_id = moi), '[]'::jsonb),
    'restaurants', coalesce((select jsonb_agg(jsonb_build_object('restaurant', r.nom, 'role', ro.nom,
        'actif', e.actif, 'depuis', e.cree_le) order by e.cree_le)
      from public.employes e join public.restaurants r on r.id = e.restaurant_id
      join public.roles ro on ro.id = e.role_id where e.utilisateur_id = moi), '[]'::jsonb),
    'commandes', coalesce((select jsonb_agg(jsonb_build_object('restaurant', r.nom, 'numero', c.numero,
        'date', c.cree_le, 'mode', c.mode, 'statut', c.statut, 'total', c.total, 'devise', r.devise,
        'prenom', c.prenom_client, 'telephone', c.telephone_client, 'email', c.email_client,
        'adresse_livraison', c.adresse_livraison) order by c.cree_le desc)
      from public.commandes c join public.restaurants r on r.id = c.restaurant_id
      where c.cree_par = moi and c.origine <> 'caisse'), '[]'::jsonb),
    'fiches_clients', coalesce((select jsonb_agg(jsonb_build_object('restaurant', r.nom, 'prenom', cl.prenom,
        'nom', cl.nom, 'telephone', cl.telephone, 'email', cl.email, 'preferences', cl.preferences,
        'consentement_marketing', cl.consentement_marketing))
      from public.clients cl join public.restaurants r on r.id = cl.restaurant_id
      where cl.utilisateur_id = moi), '[]'::jsonb),
    'demandes_rgpd', coalesce((select jsonb_agg(jsonb_build_object('type', d.type, 'statut', d.statut,
        'cree_le', d.cree_le, 'reponse', d.reponse) order by d.cree_le)
      from public.demandes_rgpd d where d.utilisateur_id = moi), '[]'::jsonb)
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Suppression de son compte (droit à l'effacement)
-- Refusée au personnel de la plateforme et au propriétaire d'une organisation qui a
-- encore des restaurants non résiliés. Le profil est anonymisé, les accès aux
-- restaurants coupés, les coordonnées de client effacées des commandes et fiches.
-- Les montants des commandes et écritures de caisse restent (obligation comptable).
-- -----------------------------------------------------------------------------
create or replace function public.supprimer_mon_compte()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  moi uuid := (select auth.uid());
begin
  if moi is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  if exists (select 1 from public.utilisateurs_roles ur where ur.utilisateur_id = moi
             and ur.role in ('super_admin', 'support_plateforme')) then
    raise exception 'Un compte de l''équipe Restoeat ne peut pas être supprimé ainsi'
      using errcode = '42501';
  end if;
  if exists (select 1 from public.utilisateurs_roles ur
             join public.restaurants r on r.organisation_id = ur.organisation_id
             where ur.utilisateur_id = moi and ur.role = 'proprietaire_organisation'
               and r.statut <> 'resilie') then
    raise exception 'Vous êtes propriétaire de restaurants encore actifs : résiliez leur abonnement avant de supprimer votre compte'
      using errcode = '55000';
  end if;

  -- Coordonnées de client : commandes passées en ligne ou par QR code, fiches clients liées.
  update public.commandes set prenom_client = null, nom_client = null, telephone_client = null,
    email_client = null, adresse_livraison = null, indications_livraison = null,
    latitude_livraison = null, longitude_livraison = null
  where cree_par = moi and origine <> 'caisse';
  update public.commandes c set prenom_client = null, nom_client = null, telephone_client = null,
    email_client = null, adresse_livraison = null, indications_livraison = null,
    latitude_livraison = null, longitude_livraison = null
  where c.client_id in (select cl.id from public.clients cl where cl.utilisateur_id = moi);
  update public.clients set prenom = null, nom = null, telephone = null, email = null, preferences = null,
    utilisateur_id = null, consentement_marketing = false, consentement_le = null, anonymise_le = now()
  where utilisateur_id = moi;

  -- Accès : plus aucun restaurant ni rôle d'organisation.
  update public.employes set actif = false, code_pin_hash = null where utilisateur_id = moi;
  delete from public.utilisateurs_roles where utilisateur_id = moi;

  -- Profil anonymisé : le nom n'apparaît plus nulle part (tickets et journaux gardent l'identifiant technique).
  update public.utilisateurs set prenom = '', nom = 'Compte supprimé', telephone = null, identifiant = null,
    supprime_le = now()
  where id = moi;

  insert into public.journaux_activite (acteur_id, acteur_type, action, cible_table, cible_id)
  values (moi, 'utilisateur', 'compte.supprime', 'utilisateurs', moi);
end;
$$;

-- -----------------------------------------------------------------------------
-- Durées de conservation (R25) : purge par le Super Admin
-- - tentatives de connexion et échecs d'appairage : 90 jours ;
-- - codes d'appairage expirés : 30 jours ;
-- - fiches clients sans commande depuis 3 ans : anonymisées, ainsi que leurs commandes ;
-- - coordonnées des clients sur les commandes de plus de 3 ans : effacées ;
-- - demandes RGPD clôturées depuis plus de 3 ans : supprimées.
-- -----------------------------------------------------------------------------
create or replace function public.admin_purger_donnees()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  n_tentatives integer;
  n_echecs integer;
  n_codes integer;
  n_clients integer;
  n_commandes integer;
  n_demandes integer;
  bilan jsonb;
begin
  if not prive.est_super_admin() then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  delete from public.tentatives_connexion where cree_le < now() - interval '90 days';
  get diagnostics n_tentatives = row_count;
  delete from public.echecs_appairage where le < now() - interval '90 days';
  get diagnostics n_echecs = row_count;
  delete from public.codes_appairage where expire_le < now() - interval '30 days';
  get diagnostics n_codes = row_count;

  update public.clients cl set prenom = null, nom = null, telephone = null, email = null, preferences = null,
    utilisateur_id = null, consentement_marketing = false, consentement_le = null, anonymise_le = now()
  where cl.anonymise_le is null and cl.cree_le < now() - interval '3 years'
    and not exists (select 1 from public.commandes c where c.client_id = cl.id
                    and c.cree_le > now() - interval '3 years');
  get diagnostics n_clients = row_count;

  update public.commandes set prenom_client = null, nom_client = null, telephone_client = null,
    email_client = null, adresse_livraison = null, indications_livraison = null,
    latitude_livraison = null, longitude_livraison = null
  where cree_le < now() - interval '3 years'
    and (prenom_client is not null or nom_client is not null or telephone_client is not null
         or email_client is not null or adresse_livraison is not null);
  get diagnostics n_commandes = row_count;

  delete from public.demandes_rgpd where statut in ('traitee', 'refusee')
    and traitee_le < now() - interval '3 years';
  get diagnostics n_demandes = row_count;

  bilan := jsonb_build_object('tentatives_connexion', n_tentatives, 'echecs_appairage', n_echecs,
    'codes_appairage', n_codes, 'clients_anonymises', n_clients, 'commandes_anonymisees', n_commandes,
    'demandes_rgpd', n_demandes);
  insert into public.journaux_activite (acteur_id, acteur_type, action, details)
  values ((select auth.uid()), 'super_admin', 'rgpd.purge', bilan);
  return bilan;
end;
$$;

-- -----------------------------------------------------------------------------
-- Droits
-- -----------------------------------------------------------------------------
revoke execute on function public.accepter_cgu(text), public.informations_legales(),
  public.deposer_demande_rgpd(text, text, text), public.admin_traiter_demande_rgpd(uuid, text, text),
  public.mes_donnees(), public.supprimer_mon_compte(), public.admin_purger_donnees() from public, anon;
grant execute on function public.informations_legales(), public.deposer_demande_rgpd(text, text, text)
  to anon, authenticated;
grant execute on function public.accepter_cgu(text), public.admin_traiter_demande_rgpd(uuid, text, text),
  public.mes_donnees(), public.supprimer_mon_compte(), public.admin_purger_donnees() to authenticated;

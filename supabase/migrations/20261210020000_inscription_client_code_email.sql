-- =============================================================================
-- Inscription par code envoyé par e-mail (R17.7, R17.18)
-- -----------------------------------------------------------------------------
-- Le client saisit prénom, nom, téléphone (indicatif + numéro) et e-mail. Il reçoit un code à
-- 6 chiffres (même mécanisme que la double authentification : empreinte SHA-256, 10 minutes,
-- 5 essais). Le compte n'est créé qu'une fois le code validé ; il choisit ensuite son mot de passe.
-- Table et fonctions réservées au serveur (service_role) : le navigateur n'y accède jamais.
-- =============================================================================

create table public.inscriptions_en_attente (
  id uuid primary key default gen_random_uuid(),
  email text not null check (char_length(email) <= 254),
  prenom text not null check (char_length(prenom) between 1 and 80),
  nom text not null check (char_length(nom) between 1 and 80),
  telephone text not null check (char_length(telephone) <= 30),
  -- « client » (marketplace) ou « personnel » (restaurateur qui inscrit son restaurant).
  type public.type_utilisateur not null default 'client' check (type in ('client', 'personnel')),
  cgu_version text check (char_length(cgu_version) <= 20),
  -- Vrai si l'adresse a déjà un compte : un e-mail l'en avertit, aucun code n'est utilisable.
  compte_existant boolean not null default false,
  -- SHA-256 du code et de l'identifiant de la demande : le code en clair n'est jamais conservé.
  code_empreinte text not null,
  tentatives smallint not null default 0,
  expire_le timestamptz not null,
  validee_le timestamptz,
  cree_le timestamptz not null default now()
);

create index inscriptions_en_attente_email on public.inscriptions_en_attente (email, cree_le desc);

comment on table public.inscriptions_en_attente is
  'Demandes d''inscription en attente du code reçu par e-mail (empreintes). Serveur uniquement.';

alter table public.inscriptions_en_attente enable row level security;
revoke all on public.inscriptions_en_attente from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Création d'une demande (ou nouveau code pour une demande en cours).
-- Renvoie { id, code, compte_existant } ou null si trop de codes ont été demandés.
-- -----------------------------------------------------------------------------
create or replace function public.creer_inscription_en_attente(
  adresse text,
  prenom_saisi text,
  nom_saisi text,
  telephone_saisi text,
  type_compte text,
  version_cgu text,
  demande uuid default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  courriel text := lower(btrim(adresse));
  code text;
  ligne public.inscriptions_en_attente;
  existant boolean;
begin
  if courriel is null or courriel = '' or position('@' in courriel) = 0 then
    raise exception 'Adresse e-mail invalide' using errcode = '22023';
  end if;

  -- Au plus 5 codes par adresse par quart d'heure, et un code toutes les 30 secondes.
  if (select count(*) from public.inscriptions_en_attente i
      where i.email = courriel and i.cree_le > now() - interval '15 minutes') >= 5
     or exists (select 1 from public.inscriptions_en_attente i
                where i.email = courriel and i.cree_le > now() - interval '30 seconds') then
    return null;
  end if;

  existant := exists (select 1 from auth.users u where lower(u.email) = courriel);

  -- 6 chiffres tirés d'un UUID aléatoire (générateur cryptographique de PostgreSQL).
  code := lpad(
    ((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint) % 1000000)::text,
    6, '0');

  -- Un seul code valable à la fois par adresse : les demandes précédentes sont remplacées.
  delete from public.inscriptions_en_attente i where i.email = courriel and i.validee_le is null;

  insert into public.inscriptions_en_attente (
    id, email, prenom, nom, telephone, type, cgu_version, compte_existant, code_empreinte, expire_le)
  values (
    coalesce(demande, gen_random_uuid()),
    courriel,
    left(btrim(prenom_saisi), 80),
    left(btrim(nom_saisi), 80),
    left(btrim(telephone_saisi), 30),
    case when type_compte = 'personnel' then 'personnel'::public.type_utilisateur
         else 'client'::public.type_utilisateur end,
    nullif(left(coalesce(version_cgu, ''), 20), ''),
    existant,
    'a_calculer',
    now() + interval '10 minutes'
  )
  returning * into ligne;

  update public.inscriptions_en_attente
  set code_empreinte = encode(sha256(convert_to(code || ':' || ligne.id::text, 'UTF8')), 'hex')
  where id = ligne.id;

  -- Ménage : demandes de plus d'un jour.
  delete from public.inscriptions_en_attente i where i.cree_le < now() - interval '1 day';

  return jsonb_build_object('id', ligne.id, 'code', code, 'compte_existant', existant);
end;
$$;

-- -----------------------------------------------------------------------------
-- Demande en cours (pour afficher l'adresse masquée et renvoyer un code).
-- -----------------------------------------------------------------------------
create or replace function public.lire_inscription_en_attente(demande uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', i.id, 'email', i.email, 'prenom', i.prenom, 'nom', i.nom,
    'telephone', i.telephone, 'type', i.type, 'cgu_version', i.cgu_version,
    'utilisable', i.tentatives < 5 and i.expire_le > now())
  from public.inscriptions_en_attente i
  where i.id = demande and i.validee_le is null;
$$;

-- -----------------------------------------------------------------------------
-- Validation du code. Résultat : { statut: ok | incorrect | expire | bloque | aucun_code, ... }
-- Avec « ok », la demande est marquée validée et ses informations sont renvoyées
-- pour créer le compte.
-- -----------------------------------------------------------------------------
create or replace function public.valider_code_inscription(demande uuid, code_saisi text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  ligne public.inscriptions_en_attente;
begin
  select * into ligne
  from public.inscriptions_en_attente i
  where i.id = demande and i.validee_le is null
  for update;

  if not found then
    return jsonb_build_object('statut', 'aucun_code');
  end if;
  if ligne.tentatives >= 5 then
    return jsonb_build_object('statut', 'bloque');
  end if;
  if ligne.expire_le < now() then
    return jsonb_build_object('statut', 'expire');
  end if;

  if ligne.compte_existant or ligne.code_empreinte <> encode(
       sha256(convert_to(coalesce(btrim(code_saisi), '') || ':' || ligne.id::text, 'UTF8')), 'hex') then
    update public.inscriptions_en_attente set tentatives = tentatives + 1 where id = ligne.id;
    return jsonb_build_object(
      'statut', case when ligne.tentatives + 1 >= 5 then 'bloque' else 'incorrect' end);
  end if;

  update public.inscriptions_en_attente set validee_le = now() where id = ligne.id;
  return jsonb_build_object(
    'statut', 'ok', 'email', ligne.email, 'prenom', ligne.prenom, 'nom', ligne.nom,
    'telephone', ligne.telephone, 'type', ligne.type, 'cgu_version', ligne.cgu_version);
end;
$$;

revoke execute on function public.creer_inscription_en_attente(text, text, text, text, text, text, uuid)
  from public, anon, authenticated;
revoke execute on function public.lire_inscription_en_attente(uuid) from public, anon, authenticated;
revoke execute on function public.valider_code_inscription(uuid, text) from public, anon, authenticated;
grant execute on function public.creer_inscription_en_attente(text, text, text, text, text, text, uuid)
  to service_role;
grant execute on function public.lire_inscription_en_attente(uuid) to service_role;
grant execute on function public.valider_code_inscription(uuid, text) to service_role;

-- -----------------------------------------------------------------------------
-- Le profil reprend aussi le téléphone saisi à l'inscription.
-- -----------------------------------------------------------------------------
create or replace function prive.creer_profil_utilisateur()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  version text := nullif(left(coalesce(new.raw_user_meta_data ->> 'cgu_version', ''), 20), '');
begin
  insert into public.utilisateurs (id, prenom, nom, telephone, type, cgu_version, cgu_acceptees_le)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'prenom', ''), 80),
    left(coalesce(new.raw_user_meta_data ->> 'nom', ''), 80),
    nullif(left(coalesce(new.raw_user_meta_data ->> 'telephone', ''), 30), ''),
    -- Le type « client » peut être demandé à l'inscription ; « appareil » est réservé au serveur.
    case when new.raw_user_meta_data ->> 'type' = 'client' then 'client'::public.type_utilisateur
         else 'personnel'::public.type_utilisateur end,
    version,
    case when version is null then null else now() end
  );
  return new;
end;
$$;

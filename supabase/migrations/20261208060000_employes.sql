-- =============================================================================
-- Bloc B5 : employés, invitations, comptes par identifiant, rôles et permissions, code PIN
-- Règles R4.1 à R4.5 (docs/BUSINESS_RULES.md).
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

-- -----------------------------------------------------------------------------
-- Invitations (le jeton n'est jamais stocké en clair : seule son empreinte SHA-256 l'est)
-- -----------------------------------------------------------------------------
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role_id uuid not null references public.roles (id) on delete cascade,
  jeton_empreinte text not null unique,
  expire_le timestamptz not null default now() + interval '7 days',
  acceptee_le timestamptz,
  annulee_le timestamptz,
  invite_par uuid references public.utilisateurs (id) on delete set null,
  cree_le timestamptz not null default now()
);

create index invitations_email on public.invitations (email) where acceptee_le is null and annulee_le is null;
create index invitations_restaurant on public.invitations (restaurant_id, cree_le desc);

alter table public.invitations enable row level security;

create policy invitations_lecture on public.invitations for select to authenticated
  using ((select prive.a_permission(restaurant_id, 'employes.gerer')));

revoke all on public.invitations from anon, authenticated;
grant select (id, restaurant_id, email, role_id, expire_le, acceptee_le, annulee_le, invite_par, cree_le)
  on public.invitations to authenticated;
grant select on public.invitations to service_role;

-- Les rôles personnalisés et les permissions par employé s'écrivent par les fonctions ci-dessous.
grant select, insert, update, delete on public.roles, public.roles_permissions, public.permissions_employes to service_role;
grant update (identifiant) on public.utilisateurs to service_role;

-- -----------------------------------------------------------------------------
-- Rang de l'utilisateur connecté dans un restaurant
-- -----------------------------------------------------------------------------
create or replace function prive.niveau_dans_restaurant(restaurant uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.acces_support a
      where a.id = prive.acces_support_actif(restaurant) and a.mode = 'intervention') then 100
    when exists (select 1 from public.restaurants r
      join public.utilisateurs_roles ur on ur.organisation_id = r.organisation_id
      where r.id = restaurant and ur.utilisateur_id = (select auth.uid())
        and ur.role = 'proprietaire_organisation') then 100
    else coalesce((select max(ro.niveau) from public.employes e
      join public.roles ro on ro.id = e.role_id
      where e.restaurant_id = restaurant and e.utilisateur_id = (select auth.uid()) and e.actif), 0)
  end;
$$;

revoke execute on function prive.niveau_dans_restaurant(uuid) from public;
grant execute on function prive.niveau_dans_restaurant(uuid) to authenticated, service_role;

-- Vérifie que l'utilisateur connecté peut attribuer ce rôle dans ce restaurant (R4.3, R4.5).
create or replace function prive.verifier_attribution(restaurant uuid, role uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  le_role public.roles%rowtype;
begin
  if not prive.a_permission(restaurant, 'employes.gerer') then
    raise exception 'Vous n''avez pas le droit de gérer l''équipe' using errcode = '42501';
  end if;
  select * into le_role from public.roles where id = role;
  if le_role.id is null or not (le_role.systeme or le_role.restaurant_id = restaurant) then
    raise exception 'Rôle inconnu' using errcode = '22023';
  end if;
  if le_role.niveau > prive.niveau_dans_restaurant(restaurant) then
    raise exception 'Vous ne pouvez pas attribuer un rôle supérieur au vôtre' using errcode = '42501';
  end if;
  if not le_role.systeme and not prive.fonctionnalite_active(restaurant, 'permissions_personnalisees') then
    raise exception 'Les rôles personnalisés sont réservés à la formule Premium' using errcode = 'P0001';
  end if;
end;
$$;

revoke execute on function prive.verifier_attribution(uuid, uuid) from public;
grant execute on function prive.verifier_attribution(uuid, uuid) to authenticated;

-- Appelée par le serveur avant de créer un compte par identifiant (même règle que l'invitation).
create or replace function public.verifier_attribution_role(restaurant uuid, role uuid)
returns void
language sql
stable
security definer
set search_path = ''
as $$
  select prive.verifier_attribution(restaurant, role);
$$;

revoke execute on function public.verifier_attribution_role(uuid, uuid) from public, anon;
grant execute on function public.verifier_attribution_role(uuid, uuid) to authenticated;

-- Vrai si, sans cet employé, le restaurant garde au moins un propriétaire actif (R4.3).
create or replace function prive.reste_un_proprietaire(restaurant uuid, employe_exclu uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.employes e
    join public.roles ro on ro.id = e.role_id
    where e.restaurant_id = restaurant and e.actif and ro.code = 'proprietaire' and ro.systeme
      and e.id <> employe_exclu
  );
$$;

-- Ferme les sessions d'une personne qui n'a plus aucun restaurant accessible (R4.4).
create or replace function prive.fermer_sessions_si_sans_acces(utilisateur uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.utilisateurs_roles ur where ur.utilisateur_id = utilisateur) then
    return;
  end if;
  if exists (select 1 from public.employes e join public.restaurants r on r.id = e.restaurant_id
    where e.utilisateur_id = utilisateur and e.actif and r.statut in ('actif', 'paiement_en_retard')) then
    return;
  end if;
  if to_regclass('auth.sessions') is not null then
    execute 'delete from auth.sessions where user_id = $1' using utilisateur;
  end if;
end;
$$;

revoke execute on function prive.reste_un_proprietaire(uuid, uuid) from public;
revoke execute on function prive.fermer_sessions_si_sans_acces(uuid) from public;

-- -----------------------------------------------------------------------------
-- Équipe
-- -----------------------------------------------------------------------------
create or replace function public.equipe_restaurant(restaurant uuid)
returns table (
  employe_id uuid,
  utilisateur_id uuid,
  prenom text,
  nom text,
  email text,
  identifiant text,
  role_id uuid,
  role_nom text,
  role_niveau integer,
  actif boolean,
  pin_defini boolean,
  cree_le timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not prive.a_permission(restaurant, 'employes.gerer') then
    raise exception 'Vous n''avez pas le droit de gérer l''équipe' using errcode = '42501';
  end if;
  return query
  select e.id, u.id, u.prenom, u.nom,
         -- Les comptes par identifiant ont une adresse technique : elle n'est pas affichée.
         case when u.identifiant is null then au.email::text end,
         u.identifiant, ro.id, ro.nom, ro.niveau, e.actif, e.code_pin_hash is not null, e.cree_le
  from public.employes e
  join public.utilisateurs u on u.id = e.utilisateur_id
  join auth.users au on au.id = u.id
  join public.roles ro on ro.id = e.role_id
  where e.restaurant_id = restaurant
  order by e.actif desc, ro.niveau desc, u.prenom;
end;
$$;

create or replace function public.inviter_employe(restaurant uuid, email_invite text, role uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  adresse text := lower(btrim(email_invite));
  jeton text := encode(extensions.gen_random_bytes(32), 'hex');
  invitation uuid;
begin
  perform prive.verifier_attribution(restaurant, role);
  if adresse !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Adresse e-mail invalide' using errcode = '22023';
  end if;
  if exists (select 1 from public.employes e join auth.users au on au.id = e.utilisateur_id
    where e.restaurant_id = restaurant and e.actif and lower(au.email) = adresse) then
    raise exception 'Cette personne fait déjà partie de l''équipe' using errcode = '23505';
  end if;
  -- Une seule invitation en attente par adresse et par restaurant.
  update public.invitations set annulee_le = now()
  where restaurant_id = restaurant and email = adresse and acceptee_le is null and annulee_le is null;

  insert into public.invitations (restaurant_id, email, role_id, jeton_empreinte, invite_par)
  values (restaurant, adresse, role, encode(extensions.digest(jeton, 'sha256'), 'hex'), (select auth.uid()))
  returning id into invitation;

  insert into public.journaux_activite (restaurant_id, acteur_id, acteur_type, acces_support_id, action, cible_table, cible_id, details)
  values (restaurant, (select auth.uid()),
          case when prive.acces_support_actif(restaurant) is not null then 'support' else 'utilisateur' end::public.type_acteur,
          prive.acces_support_actif(restaurant), 'equipe.invitation_envoyee', 'invitations', invitation,
          jsonb_build_object('role', role));
  return jeton;
end;
$$;

create or replace function public.annuler_invitation(invitation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  restaurant uuid;
begin
  select i.restaurant_id into restaurant from public.invitations i where i.id = invitation;
  if restaurant is null or not prive.a_permission(restaurant, 'employes.gerer') then
    raise exception 'Invitation introuvable' using errcode = 'P0002';
  end if;
  update public.invitations set annulee_le = now()
  where id = invitation and acceptee_le is null and annulee_le is null;
end;
$$;

-- Invitations en attente adressées à l'utilisateur connecté.
create or replace function public.mes_invitations()
returns table (id uuid, restaurant_nom text, role_nom text, expire_le timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, r.nom, ro.nom, i.expire_le
  from public.invitations i
  join public.restaurants r on r.id = i.restaurant_id
  join public.roles ro on ro.id = i.role_id
  where i.email = (select lower(au.email) from auth.users au where au.id = (select auth.uid()))
    and i.acceptee_le is null and i.annulee_le is null and i.expire_le > now()
    and r.statut in ('actif', 'paiement_en_retard')
  order by i.cree_le desc;
$$;

-- Accepte une invitation (par le jeton du lien reçu, ou par son identifiant depuis l'espace connecté).
-- L'invitation n'est valable que pour l'adresse e-mail du compte connecté.
create or replace function public.accepter_invitation(jeton text default null, invitation uuid default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  utilisateur uuid := (select auth.uid());
  adresse text := (select lower(au.email) from auth.users au where au.id = (select auth.uid()));
  ligne public.invitations%rowtype;
  slug_restaurant text;
begin
  if utilisateur is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  select * into ligne from public.invitations i
  where (jeton is not null and i.jeton_empreinte = encode(extensions.digest(jeton, 'sha256'), 'hex'))
     or (invitation is not null and i.id = invitation)
  for update;
  if ligne.id is null or ligne.acceptee_le is not null or ligne.annulee_le is not null or ligne.expire_le < now() then
    raise exception 'Invitation invalide ou expirée' using errcode = 'P0002';
  end if;
  if ligne.email <> adresse then
    raise exception 'Cette invitation est destinée à une autre adresse e-mail' using errcode = '42501';
  end if;

  insert into public.employes (restaurant_id, utilisateur_id, role_id)
  values (ligne.restaurant_id, utilisateur, ligne.role_id)
  on conflict (restaurant_id, utilisateur_id) do update set role_id = excluded.role_id, actif = true;
  update public.invitations set acceptee_le = now() where id = ligne.id;

  insert into public.journaux_activite (restaurant_id, acteur_id, acteur_type, action, cible_table, cible_id)
  values (ligne.restaurant_id, utilisateur, 'utilisateur', 'equipe.invitation_acceptee', 'invitations', ligne.id);

  select slug into slug_restaurant from public.restaurants where id = ligne.restaurant_id;
  return slug_restaurant;
end;
$$;

create or replace function public.changer_role_employe(employe uuid, role uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  cible record;
begin
  select e.id, e.restaurant_id, ro.niveau, ro.code, ro.systeme into cible
  from public.employes e join public.roles ro on ro.id = e.role_id where e.id = employe;
  if cible.id is null then
    raise exception 'Employé introuvable' using errcode = 'P0002';
  end if;
  perform prive.verifier_attribution(cible.restaurant_id, role);
  if cible.niveau > prive.niveau_dans_restaurant(cible.restaurant_id) then
    raise exception 'Vous ne pouvez pas modifier un rôle supérieur au vôtre' using errcode = '42501';
  end if;
  if cible.code = 'proprietaire' and cible.systeme
     and not exists (select 1 from public.roles where id = role and code = 'proprietaire' and systeme)
     and not prive.reste_un_proprietaire(cible.restaurant_id, employe) then
    raise exception 'Le restaurant doit garder au moins un propriétaire' using errcode = 'P0001';
  end if;
  update public.employes set role_id = role where id = employe;
  insert into public.journaux_activite (restaurant_id, acteur_id, acteur_type, acces_support_id, action, cible_table, cible_id, details)
  values (cible.restaurant_id, (select auth.uid()),
          case when prive.acces_support_actif(cible.restaurant_id) is not null then 'support' else 'utilisateur' end::public.type_acteur,
          prive.acces_support_actif(cible.restaurant_id), 'equipe.role_modifie', 'employes', employe,
          jsonb_build_object('role', role));
end;
$$;

-- Retire un employé : son accès est coupé tout de suite, son historique reste à son nom (R4.4).
create or replace function public.retirer_employe(employe uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  cible record;
begin
  select e.id, e.restaurant_id, e.utilisateur_id, ro.niveau, ro.code, ro.systeme into cible
  from public.employes e join public.roles ro on ro.id = e.role_id where e.id = employe and e.actif;
  if cible.id is null or not prive.a_permission(cible.restaurant_id, 'employes.gerer') then
    raise exception 'Employé introuvable' using errcode = 'P0002';
  end if;
  if cible.niveau > prive.niveau_dans_restaurant(cible.restaurant_id) then
    raise exception 'Vous ne pouvez pas retirer une personne de rang supérieur' using errcode = '42501';
  end if;
  if cible.code = 'proprietaire' and cible.systeme and not prive.reste_un_proprietaire(cible.restaurant_id, employe) then
    raise exception 'Le restaurant doit garder au moins un propriétaire' using errcode = 'P0001';
  end if;
  update public.employes set actif = false, code_pin_hash = null where id = employe;
  perform prive.fermer_sessions_si_sans_acces(cible.utilisateur_id);
  insert into public.journaux_activite (restaurant_id, acteur_id, acteur_type, acces_support_id, action, cible_table, cible_id)
  values (cible.restaurant_id, (select auth.uid()),
          case when prive.acces_support_actif(cible.restaurant_id) is not null then 'support' else 'utilisateur' end::public.type_acteur,
          prive.acces_support_actif(cible.restaurant_id), 'equipe.employe_retire', 'employes', employe);
end;
$$;

-- -----------------------------------------------------------------------------
-- Code PIN (changement rapide d'employé sur une tablette partagée, R4.2)
-- -----------------------------------------------------------------------------
create or replace function public.definir_mon_code_pin(restaurant uuid, code_pin text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if code_pin !~ '^[0-9]{4,6}$' then
    raise exception 'Le code PIN doit contenir 4 à 6 chiffres' using errcode = '22023';
  end if;
  update public.employes
  set code_pin_hash = extensions.crypt(code_pin, extensions.gen_salt('bf', 8))
  where restaurant_id = restaurant and utilisateur_id = (select auth.uid()) and actif;
  if not found then
    raise exception 'Vous ne faites pas partie de ce restaurant' using errcode = '42501';
  end if;
end;
$$;

-- Restaurants où l'utilisateur connecté travaille, avec l'état de son code PIN.
create or replace function public.mes_codes_pin()
returns table (restaurant_id uuid, restaurant_nom text, pin_defini boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.nom, e.code_pin_hash is not null
  from public.employes e
  join public.restaurants r on r.id = e.restaurant_id
  where e.utilisateur_id = (select auth.uid()) and e.actif and r.statut in ('actif', 'paiement_en_retard')
  order by r.nom;
$$;

-- Vérifie le code PIN d'un employé du restaurant. 5 erreurs en 15 minutes bloquent ce code.
create or replace function public.verifier_code_pin(restaurant uuid, employe uuid, code_pin text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  empreinte_cle text := encode(extensions.digest('pin:' || employe::text, 'sha256'), 'hex');
  empreinte_pin text;
  correct boolean;
begin
  if restaurant not in (select prive.restaurants_accessibles()) then
    raise exception 'Restaurant inaccessible' using errcode = '42501';
  end if;
  if (select count(*) from public.tentatives_connexion
      where cle_empreinte = empreinte_cle and not reussie and cree_le > now() - interval '15 minutes') >= 5 then
    raise exception 'Trop d''essais : code PIN bloqué pendant 15 minutes' using errcode = 'P0001';
  end if;
  select e.code_pin_hash into empreinte_pin from public.employes e
  where e.id = employe and e.restaurant_id = restaurant and e.actif;
  correct := empreinte_pin is not null and extensions.crypt(code_pin, empreinte_pin) = empreinte_pin;
  insert into public.tentatives_connexion (cle_empreinte, reussie) values (empreinte_cle, correct);
  return correct;
end;
$$;

-- -----------------------------------------------------------------------------
-- Rôles personnalisés et permissions par employé (Premium, R4.5)
-- Personne ne peut donner une permission qu'il n'a pas lui-même (R4.3).
-- -----------------------------------------------------------------------------
create or replace function prive.verifier_permissions_attribuables(restaurant uuid, liste text[])
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  permission text;
begin
  if not prive.a_permission(restaurant, 'employes.gerer') then
    raise exception 'Vous n''avez pas le droit de gérer l''équipe' using errcode = '42501';
  end if;
  if not prive.fonctionnalite_active(restaurant, 'permissions_personnalisees') then
    raise exception 'Les permissions personnalisées sont réservées à la formule Premium' using errcode = 'P0001';
  end if;
  foreach permission in array coalesce(liste, '{}') loop
    if not exists (select 1 from public.permissions where code = permission) then
      raise exception 'Permission inconnue' using errcode = '22023';
    end if;
    if not prive.a_permission(restaurant, permission) then
      raise exception 'Vous ne pouvez pas donner une permission que vous n''avez pas' using errcode = '42501';
    end if;
  end loop;
end;
$$;

revoke execute on function prive.verifier_permissions_attribuables(uuid, text[]) from public;

create or replace function public.enregistrer_role(restaurant uuid, nom_role text, liste_permissions text[], role uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  identifiant_role uuid := role;
begin
  perform prive.verifier_permissions_attribuables(restaurant, liste_permissions);
  if char_length(btrim(coalesce(nom_role, ''))) not between 2 and 60 then
    raise exception 'Nom de rôle invalide' using errcode = '22023';
  end if;
  if identifiant_role is null then
    insert into public.roles (restaurant_id, code, nom, systeme, niveau)
    values (restaurant,
            'personnalise_' || translate(substr(md5(gen_random_uuid()::text), 1, 10), '0123456789', 'ghijklmnop'),
            btrim(nom_role), false, least(prive.niveau_dans_restaurant(restaurant) - 1, 80))
    returning id into identifiant_role;
  else
    update public.roles set nom = btrim(nom_role)
    where id = identifiant_role and restaurant_id = restaurant and not systeme;
    if not found then
      raise exception 'Rôle introuvable' using errcode = 'P0002';
    end if;
    delete from public.roles_permissions where role_id = identifiant_role;
  end if;
  insert into public.roles_permissions (role_id, permission_code)
  select identifiant_role, p from unnest(coalesce(liste_permissions, '{}')) as p
  on conflict do nothing;
  insert into public.journaux_activite (restaurant_id, acteur_id, acteur_type, action, cible_table, cible_id, details)
  values (restaurant, (select auth.uid()), 'utilisateur', 'equipe.role_enregistre', 'roles', identifiant_role,
          jsonb_build_object('permissions', liste_permissions));
  return identifiant_role;
end;
$$;

create or replace function public.supprimer_role(role uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  restaurant uuid;
begin
  select r.restaurant_id into restaurant from public.roles r where r.id = role and not r.systeme;
  if restaurant is null or not prive.a_permission(restaurant, 'employes.gerer') then
    raise exception 'Rôle introuvable' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.employes where role_id = role and actif) then
    raise exception 'Ce rôle est encore attribué' using errcode = 'P0001';
  end if;
  delete from public.roles where id = role;
end;
$$;

-- accordee : true (ajoute), false (retire), null (revient au rôle).
create or replace function public.definir_permission_employe(employe uuid, permission text, accordee boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  cible record;
begin
  select e.id, e.restaurant_id, ro.niveau into cible
  from public.employes e join public.roles ro on ro.id = e.role_id where e.id = employe and e.actif;
  if cible.id is null then
    raise exception 'Employé introuvable' using errcode = 'P0002';
  end if;
  perform prive.verifier_permissions_attribuables(cible.restaurant_id, array[permission]);
  if cible.niveau > prive.niveau_dans_restaurant(cible.restaurant_id) then
    raise exception 'Vous ne pouvez pas modifier une personne de rang supérieur' using errcode = '42501';
  end if;
  if accordee is null then
    delete from public.permissions_employes where employe_id = employe and permission_code = permission;
  else
    insert into public.permissions_employes (employe_id, permission_code, accordee)
    values (employe, permission, accordee)
    on conflict (employe_id, permission_code) do update set accordee = excluded.accordee;
  end if;
  insert into public.journaux_activite (restaurant_id, acteur_id, acteur_type, action, cible_table, cible_id, details)
  values (cible.restaurant_id, (select auth.uid()), 'utilisateur', 'equipe.permission_modifiee', 'employes', employe,
          jsonb_build_object('permission', permission, 'accordee', accordee));
end;
$$;

revoke execute on function public.equipe_restaurant(uuid) from public, anon;
revoke execute on function public.inviter_employe(uuid, text, uuid) from public, anon;
revoke execute on function public.annuler_invitation(uuid) from public, anon;
revoke execute on function public.mes_invitations() from public, anon;
revoke execute on function public.accepter_invitation(text, uuid) from public, anon;
revoke execute on function public.changer_role_employe(uuid, uuid) from public, anon;
revoke execute on function public.retirer_employe(uuid) from public, anon;
revoke execute on function public.definir_mon_code_pin(uuid, text) from public, anon;
revoke execute on function public.verifier_code_pin(uuid, uuid, text) from public, anon;
revoke execute on function public.mes_codes_pin() from public, anon;
revoke execute on function public.enregistrer_role(uuid, text, text[], uuid) from public, anon;
revoke execute on function public.supprimer_role(uuid) from public, anon;
revoke execute on function public.definir_permission_employe(uuid, text, boolean) from public, anon;

grant execute on function public.equipe_restaurant(uuid) to authenticated;
grant execute on function public.inviter_employe(uuid, text, uuid) to authenticated;
grant execute on function public.annuler_invitation(uuid) to authenticated;
grant execute on function public.mes_invitations() to authenticated;
grant execute on function public.accepter_invitation(text, uuid) to authenticated;
grant execute on function public.changer_role_employe(uuid, uuid) to authenticated;
grant execute on function public.retirer_employe(uuid) to authenticated;
grant execute on function public.definir_mon_code_pin(uuid, text) to authenticated;
grant execute on function public.verifier_code_pin(uuid, uuid, text) to authenticated;
grant execute on function public.mes_codes_pin() to authenticated;
grant execute on function public.enregistrer_role(uuid, text, text[], uuid) to authenticated;
grant execute on function public.supprimer_role(uuid) to authenticated;
grant execute on function public.definir_permission_employe(uuid, text, boolean) to authenticated;

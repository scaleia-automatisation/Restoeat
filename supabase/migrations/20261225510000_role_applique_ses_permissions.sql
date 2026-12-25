-- =============================================================================
-- Attribuer un rôle à une personne lui donne toutes les permissions de ce rôle (R4.5).
--
-- Avant, une permission retirée à la main avec l'ancien rôle restait retirée avec le nouveau.
-- Les permissions ajoutées à la main en plus du rôle sont conservées.
-- =============================================================================

create or replace function public.changer_role_employe(employe uuid, role uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  cible record;
begin
  select e.id, e.restaurant_id, e.role_id, ro.niveau, ro.code, ro.systeme into cible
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
  -- Le nouveau rôle s'applique en entier : ses permissions ne restent pas retirées à la main.
  -- On ne rend jamais une permission que l'on n'a pas soi-même (R4.3).
  if cible.role_id is distinct from role then
    delete from public.permissions_employes pe
    using public.roles_permissions rp
    where pe.employe_id = employe
      and rp.role_id = role
      and rp.permission_code = pe.permission_code
      and prive.a_permission(cible.restaurant_id, pe.permission_code);
  end if;
  insert into public.journaux_activite (restaurant_id, acteur_id, acteur_type, acces_support_id, action, cible_table, cible_id, details)
  values (cible.restaurant_id, (select auth.uid()),
          case when prive.acces_support_actif(cible.restaurant_id) is not null then 'support' else 'utilisateur' end::public.type_acteur,
          prive.acces_support_actif(cible.restaurant_id), 'equipe.role_modifie', 'employes', employe,
          jsonb_build_object('role', role));
end;
$$;

-- =============================================================================
-- Permissions d'un employé enregistrées en une seule fois (règle R4.5).
--
-- L'écran envoie les cases cochées et décochées ; seules les différences avec le rôle
-- sont gardées dans permissions_employes. Tout passe, ou rien ne change.
-- Additive : definir_permission_employe reste disponible.
-- =============================================================================

create or replace function public.definir_permissions_employe(employe uuid, cochees text[], decochees text[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  cible record;
  changements jsonb;
begin
  select e.id, e.restaurant_id, e.role_id, ro.niveau into cible
  from public.employes e join public.roles ro on ro.id = e.role_id
  where e.id = employe and e.actif
  for update of e;
  if cible.id is null then
    raise exception 'Employé introuvable' using errcode = 'P0002';
  end if;
  if coalesce(cochees, '{}') && coalesce(decochees, '{}') then
    raise exception 'Une permission ne peut pas être cochée et décochée' using errcode = '22023';
  end if;

  -- accordee nulle : la permission suit de nouveau le rôle.
  select coalesce(jsonb_agg(jsonb_build_object('permission', v.code, 'accordee', v.accordee) order by v.code), '[]')
  into changements
  from (
    select s.code, nullif(s.voulue, exists (
             select 1 from public.roles_permissions rp
             where rp.role_id = cible.role_id and rp.permission_code = s.code)) as accordee
    from (
      select distinct c as code, true as voulue from unnest(cochees) as c
      union all
      select distinct d, false from unnest(decochees) as d
    ) s
  ) v
  left join public.permissions_employes pe on pe.employe_id = employe and pe.permission_code = v.code
  where v.accordee is distinct from pe.accordee;

  perform prive.verifier_permissions_attribuables(cible.restaurant_id,
    array(select c ->> 'permission' from jsonb_array_elements(changements) as c));
  if cible.niveau > prive.niveau_dans_restaurant(cible.restaurant_id) then
    raise exception 'Vous ne pouvez pas modifier une personne de rang supérieur' using errcode = '42501';
  end if;
  if jsonb_array_length(changements) = 0 then
    return 0;
  end if;

  delete from public.permissions_employes pe
  using jsonb_array_elements(changements) as c
  where pe.employe_id = employe and pe.permission_code = c ->> 'permission'
    and (c ->> 'accordee') is null;
  insert into public.permissions_employes (employe_id, permission_code, accordee)
  select employe, c ->> 'permission', (c ->> 'accordee')::boolean
  from jsonb_array_elements(changements) as c
  where (c ->> 'accordee') is not null
  on conflict (employe_id, permission_code) do update set accordee = excluded.accordee;

  insert into public.journaux_activite (restaurant_id, acteur_id, acteur_type, action, cible_table, cible_id, details)
  values (cible.restaurant_id, (select auth.uid()), 'utilisateur', 'equipe.permission_modifiee', 'employes', employe,
          jsonb_build_object('changements', changements));
  return jsonb_array_length(changements);
end;
$$;

revoke execute on function public.definir_permissions_employe(uuid, text[], text[]) from public, anon;
grant execute on function public.definir_permissions_employe(uuid, text[], text[]) to authenticated;

-- =============================================================================
-- Écran comptoir : onglets « Aujourd'hui » et « Hier » (R11.20).
-- Complète flux_ecran, sans le modifier : quelles commandes en cours sont celles
-- d'hier, et les commandes déjà remises des deux jours. Lecture seule.
-- Une commande prise hier pour aujourd'hui compte pour aujourd'hui.
-- Comme flux_ecran : ni nom de famille, ni téléphone, ni montant.
-- =============================================================================
create or replace function public.jours_comptoir(ecran uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  e record;
  aujourdhui date;
  fuseau text;
  resultat jsonb;
begin
  select ec.id, ec.restaurant_id, ec.type, ec.actif into e from public.ecrans ec where ec.id = ecran;
  if e.id is null or e.type <> 'comptoir' or not prive.peut_utiliser_ecran(ecran) then
    raise exception 'Écran introuvable' using errcode = 'P0002';
  end if;
  select r.fuseau_horaire into fuseau from public.restaurants r where r.id = e.restaurant_id;
  if not e.actif or not prive.ecran_utilisable(ecran) then
    return jsonb_build_object('fuseau', fuseau, 'hier', '[]'::jsonb, 'remises', '[]'::jsonb);
  end if;
  aujourdhui := public.jour_service(e.restaurant_id);

  with recentes as (
    select c.*, greatest(c.jour_service,
      case when c.programmee_pour is not null
        then public.jour_service(e.restaurant_id, c.programmee_pour) end) < aujourdhui as est_hier
    from public.commandes c
    where c.restaurant_id = e.restaurant_id and c.jour_service >= aujourdhui - 1
  )
  select jsonb_build_object(
    'fuseau', fuseau,
    'hier', coalesce((select jsonb_agg(r.id) from recentes r
      where r.est_hier and r.statut in ('nouvelle', 'en_preparation', 'prete')), '[]'::jsonb),
    'remises', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'numero', r.numero,
        'prenom', r.prenom_client, 'mode', r.mode, 'emplacement', r.emplacement,
        'remise_le', r.terminee_le, 'hier', r.est_hier) order by r.terminee_le desc nulls last, r.numero desc)
      from recentes r where r.statut in ('servie', 'recuperee') and not r.test), '[]'::jsonb)
  ) into resultat;
  return resultat;
end;
$$;

revoke execute on function public.jours_comptoir(uuid) from public, anon;
grant execute on function public.jours_comptoir(uuid) to authenticated;

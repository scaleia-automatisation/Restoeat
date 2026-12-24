-- =============================================================================
-- Écran comptoir : onglet « Programmées » (R11.21).
-- jours_comptoir renvoie aussi les commandes à une heure demandée, pas encore remises,
-- d'aujourd'hui et des jours suivants, dans l'ordre de l'heure. Lecture seule.
-- L'heure demandée est `programmee_pour`, ou `heure_souhaitee` (caisse) quand cette
-- colonne existe : elle est lue par son nom pour ne pas dépendre de l'ordre des migrations.
-- Toujours ni nom de famille, ni téléphone, ni montant.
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
    return jsonb_build_object('fuseau', fuseau, 'hier', '[]'::jsonb, 'remises', '[]'::jsonb,
      'programmees', '[]'::jsonb);
  end if;
  aujourdhui := public.jour_service(e.restaurant_id);

  with recentes as (
    select c.*, greatest(c.jour_service, h.jour) < aujourdhui as est_hier
    from public.commandes c
    cross join lateral (select public.jour_service(e.restaurant_id, coalesce(c.programmee_pour,
      (to_jsonb(c) ->> 'heure_souhaitee')::timestamptz)) as jour) h
    where c.restaurant_id = e.restaurant_id and c.jour_service >= aujourdhui - 1
  ), programmees as (
    select c.*, h.heure
    from public.commandes c
    cross join lateral (select coalesce(c.programmee_pour,
      (to_jsonb(c) ->> 'heure_souhaitee')::timestamptz) as heure) h
    where c.restaurant_id = e.restaurant_id
      and c.statut in ('en_attente', 'nouvelle', 'en_preparation', 'prete')
      and not c.test
      and h.heure is not null
      and public.jour_service(e.restaurant_id, h.heure) >= aujourdhui
  )
  select jsonb_build_object(
    'fuseau', fuseau,
    'hier', coalesce((select jsonb_agg(r.id) from recentes r
      where r.est_hier and r.statut in ('nouvelle', 'en_preparation', 'prete')), '[]'::jsonb),
    'remises', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'numero', r.numero,
        'prenom', r.prenom_client, 'mode', r.mode, 'emplacement', r.emplacement,
        'remise_le', r.terminee_le, 'hier', r.est_hier) order by r.terminee_le desc nulls last, r.numero desc)
      from recentes r where r.statut in ('servie', 'recuperee') and not r.test), '[]'::jsonb),
    'programmees', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero,
        'prenom', p.prenom_client, 'mode', p.mode, 'emplacement', p.emplacement,
        'statut', p.statut, 'heure', p.heure) order by p.heure, p.numero)
      from programmees p), '[]'::jsonb)
  ) into resultat;
  return resultat;
end;
$$;

revoke execute on function public.jours_comptoir(uuid) from public, anon;
grant execute on function public.jours_comptoir(uuid) to authenticated;

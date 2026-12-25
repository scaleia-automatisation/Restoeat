-- =============================================================================
-- Écran comptoir : boutons « Vider l'écran » et « Épurer l'écran » (R11.25, R11.26).
-- - Vider : toutes les commandes arrivées sur l'écran jusque-là n'y sont plus affichées.
-- - Épurer : seulement celles déjà remises (servies ou récupérées) et entièrement payées.
-- Aucune commande n'est modifiée ni supprimée : elles restent dans « Commandes », en cuisine,
-- sur l'écran public et dans les comptes. L'onglet « Programmées » ne change pas.
-- =============================================================================
alter table public.ecrans add column vide_le timestamptz, add column epure_le timestamptz;
comment on column public.ecrans.vide_le is
  'Écran comptoir : les commandes arrivées jusqu''à cet instant sont masquées (vider_ecran_comptoir).';
comment on column public.ecrans.epure_le is
  'Écran comptoir : les commandes remises jusqu''à cet instant et payées sont masquées (vider_ecran_comptoir).';

-- Une commande arrive au comptoir quand la cuisine la reçoit : une commande en ligne acceptée, ou une
-- commande programmée lancée, après le vidage s'affiche donc normalement.
create or replace function prive.masquee_au_comptoir(c public.commandes, vide_le timestamptz, epure_le timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(epure_le is not null and c.statut in ('servie', 'recuperee') and c.statut_paiement = 'payee'
      and coalesce(c.terminee_le, c.validee_le) <= epure_le, false)
    or coalesce(vide_le is not null and greatest(c.validee_le,
      (select min(t.recue_le) from public.taches_preparation t where t.commande_id = c.id)) <= vide_le, false);
$$;

revoke execute on function prive.masquee_au_comptoir(public.commandes, timestamptz, timestamptz)
  from public, anon, authenticated;

-- `tout` : vider, sinon épurer. `jusqu_a` : instant du dernier affichage, pour ne jamais masquer une
-- commande arrivée entre-temps et que l'employé n'a pas vue.
-- Même accès que l'écran, appareil appairé compris : c'est un simple masquage.
create or replace function public.vider_ecran_comptoir(ecran uuid, tout boolean, jusqu_a timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  instant timestamptz := least(coalesce(jusqu_a, now()), now());
begin
  if not prive.peut_utiliser_ecran(ecran) or not prive.ecran_utilisable(ecran) then
    raise exception 'Écran introuvable' using errcode = 'P0002';
  end if;
  update public.ecrans e set
    vide_le = case when tout then greatest(e.vide_le, instant) else e.vide_le end,
    epure_le = case when tout then e.epure_le else greatest(e.epure_le, instant) end
  where e.id = vider_ecran_comptoir.ecran and e.type = 'comptoir' and e.actif;
  if not found then
    raise exception 'Écran introuvable' using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function public.vider_ecran_comptoir(uuid, boolean, timestamptz) from public, anon;
grant execute on function public.vider_ecran_comptoir(uuid, boolean, timestamptz) to authenticated;

-- commandes_ecran : inchangée, sauf les commandes masquées au comptoir.
CREATE OR REPLACE FUNCTION prive.commandes_ecran(ecran uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'numero', c.numero, 'numero_affiche', c.numero_affiche, 'prenom', c.prenom_client, 'statut', c.statut, 'mode', c.mode,
      'emplacement', case when e.type = 'comptoir' then c.emplacement end,
      -- Pour la remise, au comptoir seulement : l'écran public ne montre ni heure demandée ni adresse (R12.2).
      'heure_prevue', case when e.type = 'comptoir' and c.mode <> 'sur_place'
        then coalesce(c.programmee_pour, c.heure_souhaitee) end,
      'adresse_livraison', case when e.type = 'comptoir' and c.mode = 'livraison' then c.adresse_livraison end,
      -- Temps écoulé depuis l'enregistrement, au comptoir (depuis le lancement si elle est programmée).
      'recue_le', case when e.type = 'comptoir' then case when c.programmee_pour is null then c.validee_le
        else greatest(c.validee_le, (select min(t.recue_le) from public.taches_preparation t
                                     where t.commande_id = c.id)) end end,
      'prete_le', c.prete_le,
      'estimee_le', case when pr.afficher_temps_estime_client and c.temps_estime_minutes is not null
                     then c.validee_le + make_interval(mins => c.temps_estime_minutes) end)
      order by c.validee_le, c.numero), '[]'::jsonb)
  from public.ecrans e
  join public.commandes c on c.restaurant_id = e.restaurant_id
  left join public.parametres_restaurants pr on pr.restaurant_id = e.restaurant_id
  where e.id = ecran
    and c.jour_service >= public.jour_service(e.restaurant_id) - 1
    and (e.type <> 'comptoir' or not prive.masquee_au_comptoir(c, e.vide_le, e.epure_le))
    and (e.type = 'comptoir' or c.programmee_pour is not null or c.validee_le > now() - interval '3 hours'
      or c.jour_service >= public.jour_service(e.restaurant_id))
    and (c.statut in ('nouvelle', 'en_preparation')
      or (c.statut = 'prete' and (e.type = 'comptoir'
        or c.prete_le > now() - make_interval(mins => case
             when (e.parametres ->> 'dureePrete') ~ '^[0-9]{1,3}$'
               then least(greatest((e.parametres ->> 'dureePrete')::integer, 1), 120)
             else 10 end))));
$function$;

-- jours_comptoir : inchangée, sauf les commandes masquées.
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
  select ec.id, ec.restaurant_id, ec.type, ec.actif, ec.vide_le, ec.epure_le into e from public.ecrans ec where ec.id = ecran;
  if e.id is null or e.type <> 'comptoir' or not prive.peut_utiliser_ecran(ecran) then
    raise exception 'Écran introuvable' using errcode = 'P0002';
  end if;
  select r.fuseau_horaire into fuseau from public.restaurants r where r.id = e.restaurant_id;
  if not e.actif or not prive.ecran_utilisable(ecran) then
    return jsonb_build_object('fuseau', fuseau, 'hier', '[]'::jsonb, 'remises', '[]'::jsonb,
      'programmees', '[]'::jsonb, 'paiements', '{}'::jsonb, 'peut_encaisser', false);
  end if;
  aujourdhui := public.jour_service(e.restaurant_id);

  with recentes as (
    select c.*, greatest(c.jour_service, h.jour) < aujourdhui
      and not (c.statut in ('nouvelle', 'en_preparation', 'prete')
        and coalesce(c.validee_le, c.cree_le) > now() - interval '3 hours') as est_hier
    from public.commandes c
    cross join lateral (select public.jour_service(e.restaurant_id, coalesce(c.programmee_pour,
      (to_jsonb(c) ->> 'heure_souhaitee')::timestamptz)) as jour) h
    where c.restaurant_id = e.restaurant_id and c.jour_service >= aujourdhui - 1
      and not prive.masquee_au_comptoir(c, e.vide_le, e.epure_le)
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
        'numero_affiche', to_jsonb(r) ->> 'numero_affiche',
        'prenom', r.prenom_client, 'mode', r.mode, 'emplacement', r.emplacement,
        'remise_le', r.terminee_le, 'hier', r.est_hier) order by r.terminee_le desc nulls last, r.numero desc)
      from recentes r where r.statut in ('servie', 'recuperee') and not r.test), '[]'::jsonb),
    'programmees', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero,
        'numero_affiche', to_jsonb(p) ->> 'numero_affiche',
        'prenom', p.prenom_client, 'mode', p.mode, 'emplacement', p.emplacement,
        'statut', p.statut, 'heure', p.heure) order by p.heure, p.numero)
      from programmees p), '[]'::jsonb),
    'paiements', coalesce((select jsonb_object_agg(x.id, x.statut_paiement)
      from (select r.id, r.statut_paiement from recentes r where r.statut <> 'annulee'
            union select p.id, p.statut_paiement from programmees p) x), '{}'::jsonb),
    'peut_encaisser', prive.a_permission(e.restaurant_id, 'encaissements.enregistrer')
  ) into resultat;
  return resultat;
end;
$$;

revoke execute on function public.jours_comptoir(uuid) from public, anon;
grant execute on function public.jours_comptoir(uuid) to authenticated;

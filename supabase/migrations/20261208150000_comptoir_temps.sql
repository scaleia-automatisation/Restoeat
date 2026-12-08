-- =============================================================================
-- Bloc B14 : écran comptoir, écran public, temps de préparation par niveau,
-- moyennes réelles, temps estimé et mode rush.
-- Règles R12.1 à R12.4, R14.1 à R14.5 (docs/BUSINESS_RULES.md).
-- =============================================================================

-- Temps par mode de commande (R14.1). Les autres niveaux existent déjà :
-- produit, catégorie, poste et temps global (parametres_restaurants).
alter table public.modes_commande
  add column temps_preparation_minutes integer check (temps_preparation_minutes between 0 and 240);
grant update (temps_preparation_minutes) on public.modes_commande to authenticated;

-- -----------------------------------------------------------------------------
-- Mode rush (R14.4) : majoration temporaire, sur tout ou sur certaines catégories.
-- -----------------------------------------------------------------------------
create table public.periodes_rush (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  debut timestamptz not null default now(),
  fin timestamptz not null,
  majoration_minutes integer check (majoration_minutes between 1 and 120),
  majoration_pourcent integer check (majoration_pourcent between 1 and 200),
  -- null : tout le restaurant.
  categories uuid[],
  cree_par uuid references public.utilisateurs (id) on delete set null default auth.uid(),
  cree_le timestamptz not null default now(),
  check ((majoration_minutes is null) <> (majoration_pourcent is null)),
  check (fin >= debut)
);
create index periodes_rush_restaurant on public.periodes_rush (restaurant_id, fin desc);

alter table public.periodes_rush enable row level security;
create policy periodes_rush_lecture on public.periodes_rush for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
revoke all on public.periodes_rush from anon, authenticated;
grant select on public.periodes_rush to authenticated;
grant select, insert, update, delete on public.periodes_rush to service_role;

-- -----------------------------------------------------------------------------
-- Temps d'une tâche : le plus précis l'emporte (R14.1)
-- produit > catégorie > poste > mode de commande > temps global.
-- Sans la formule Premium, seul le temps global compte.
-- -----------------------------------------------------------------------------
create or replace function prive.temps_tache(tache uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case when prive.fonctionnalite_active(t.restaurant_id, 'temps_avances') then
      coalesce(p.temps_preparation_minutes, ca.temps_preparation_minutes, po.temps_preparation_minutes,
               m.temps_preparation_minutes, pr.temps_preparation_defaut_minutes, 15)
    else coalesce(pr.temps_preparation_defaut_minutes, 15) end
  from public.taches_preparation t
  join public.lignes_commande l on l.id = t.ligne_id
  join public.commandes c on c.id = t.commande_id
  left join public.produits p on p.id = l.produit_id
  left join public.categories ca on ca.id = l.categorie_id
  left join public.postes_preparation po on po.id = t.poste_id
  left join public.modes_commande m on m.restaurant_id = c.restaurant_id and m.mode = c.mode
  left join public.parametres_restaurants pr on pr.restaurant_id = t.restaurant_id
  where t.id = tache;
$$;

-- Majoration du rush en cours pour une catégorie (0 sans rush ou sans Premium).
create or replace function prive.majoration_rush(restaurant uuid, categorie uuid, duree integer)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select coalesce(r.majoration_minutes, ceil(duree * r.majoration_pourcent / 100.0)::integer)
    from public.periodes_rush r
    where r.restaurant_id = restaurant and now() >= r.debut and now() < r.fin
      and (r.categories is null or categorie = any(r.categories))
      and prive.fonctionnalite_active(restaurant, 'temps_avances')
    order by r.cree_le desc
    limit 1), 0);
$$;

-- Temps estimé (R14.3) : produit le plus long + attente due aux tâches déjà en cours
-- sur le même poste + majoration rush. Stocké en minutes depuis la validation.
create or replace function prive.estimer_commande(commande uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  restant_secondes numeric;
  estime integer;
begin
  select co.id, co.restaurant_id, co.validee_le, co.statut into c from public.commandes co where co.id = commande;
  if c.id is null or c.statut not in ('nouvelle', 'en_preparation') then
    return null;
  end if;
  with taches as (
    select t.id, t.poste_id, t.statut, t.debut_le, l.categorie_id,
      prive.temps_tache(t.id) as duree
    from public.taches_preparation t join public.lignes_commande l on l.id = t.ligne_id
    where t.commande_id = commande and t.statut in ('en_attente', 'en_preparation')
  ),
  restes as (
    select case
      when ta.statut = 'en_preparation' then
        greatest(0, extract(epoch from ta.debut_le - now()) + ta.duree * 60)
      else
        -- Le poste est libre quand la plus longue tâche en cours d'une autre commande finit.
        coalesce((select max(greatest(0, extract(epoch from autre.debut_le - now())
                                      + prive.temps_tache(autre.id) * 60))
                  from public.taches_preparation autre
                  where autre.restaurant_id = c.restaurant_id and autre.commande_id <> commande
                    and autre.statut = 'en_preparation'
                    and autre.poste_id is not distinct from ta.poste_id), 0)
        + ta.duree * 60
      end
      + prive.majoration_rush(c.restaurant_id, ta.categorie_id, ta.duree) * 60 as secondes
    from taches ta
  )
  select max(secondes) into restant_secondes from restes;
  if restant_secondes is null then
    return null;
  end if;
  estime := greatest(1, ceil(extract(epoch from now() - c.validee_le) / 60 + restant_secondes / 60)::integer);
  estime := least(estime, 1440);
  update public.commandes set temps_estime_minutes = estime where id = commande;
  return estime;
end;
$$;

-- L'estimation suit chaque changement de la commande en cuisine.
create or replace function prive.reestimer_apres_tache()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform prive.estimer_commande(new.commande_id);
  return null;
end;
$$;

create trigger taches_preparation_estimation
  after insert or update of statut, quantite_prete, poste_id on public.taches_preparation
  for each row execute function prive.reestimer_apres_tache();

-- -----------------------------------------------------------------------------
-- Mode rush : démarrer et arrêter (Premium, responsable)
-- -----------------------------------------------------------------------------
create or replace function public.demarrer_rush(restaurant uuid, duree_minutes integer, minutes integer,
  pourcent integer, categories uuid[] default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  nouvel_id uuid;
begin
  if not prive.a_permission(restaurant, 'preparation.corriger') then
    raise exception 'Vous n''avez pas le droit de lancer le mode rush' using errcode = '42501';
  end if;
  if not prive.fonctionnalite_active(restaurant, 'temps_avances') then
    raise exception 'Le mode rush est réservé à la formule Premium' using errcode = '42501';
  end if;
  if duree_minutes is null or duree_minutes not between 5 and 720 then
    raise exception 'Durée du rush : entre 5 minutes et 12 heures' using errcode = '22023';
  end if;
  if (minutes is null) = (pourcent is null) then
    raise exception 'Indiquez une majoration en minutes ou en pourcentage' using errcode = '22023';
  end if;
  if categories is not null and exists (select 1 from unnest(categories) cat
      where not exists (select 1 from public.categories ca where ca.id = cat and ca.restaurant_id = restaurant)) then
    raise exception 'Catégorie inconnue' using errcode = '22023';
  end if;
  -- Un seul rush à la fois : le précédent s'arrête.
  update public.periodes_rush set fin = now()
  where restaurant_id = restaurant and fin > now() and debut <= now();
  insert into public.periodes_rush (restaurant_id, fin, majoration_minutes, majoration_pourcent, categories)
  values (restaurant, now() + make_interval(mins => duree_minutes), minutes, pourcent,
    nullif(categories, '{}'))
  returning id into nouvel_id;
  return nouvel_id;
end;
$$;

create or replace function public.arreter_rush(restaurant uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not prive.a_permission(restaurant, 'preparation.corriger') then
    raise exception 'Vous n''avez pas le droit d''arrêter le mode rush' using errcode = '42501';
  end if;
  update public.periodes_rush set fin = now()
  where restaurant_id = restaurant and fin > now() and debut <= now();
end;
$$;

-- -----------------------------------------------------------------------------
-- Moyennes réelles par produit sur 30 jours (R14.2), hors commandes test et corrections.
-- -----------------------------------------------------------------------------
create or replace function public.moyennes_preparation(restaurant uuid)
returns table (produit_id uuid, nom text, temps_configure integer, moyenne_minutes integer, nombre integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not prive.a_permission(restaurant, 'parametres.modifier') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if not prive.fonctionnalite_active(restaurant, 'temps_avances') then
    raise exception 'Les temps de préparation avancés sont réservés à la formule Premium' using errcode = '42501';
  end if;
  return query
  select p.id, p.nom, p.temps_preparation_minutes,
    round(avg(extract(epoch from t.prete_le - t.recue_le) / 60))::integer,
    count(*)::integer
  from public.taches_preparation t
  join public.lignes_commande l on l.id = t.ligne_id
  join public.commandes c on c.id = t.commande_id
  join public.produits p on p.id = l.produit_id
  where t.restaurant_id = restaurant and t.statut = 'prete' and t.prete_le is not null
    and t.recue_le > now() - interval '30 days' and not c.test
    and not exists (select 1 from public.validations_preparation v where v.tache_id = t.id and v.correction)
  group by p.id, p.nom, p.temps_preparation_minutes
  order by p.nom;
end;
$$;

-- -----------------------------------------------------------------------------
-- Écran comptoir et écran public (R12) : les commandes, jamais de données personnelles
-- au-delà du prénom (R12.2), jamais le montant.
-- -----------------------------------------------------------------------------
create or replace function prive.commandes_ecran(ecran uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'numero', c.numero, 'prenom', c.prenom_client, 'statut', c.statut, 'mode', c.mode,
      'emplacement', case when e.type = 'comptoir' then c.emplacement end,
      'prete_le', c.prete_le,
      'estimee_le', case when pr.afficher_temps_estime_client and c.temps_estime_minutes is not null
                     then c.validee_le + make_interval(mins => c.temps_estime_minutes) end)
      order by c.validee_le, c.numero), '[]'::jsonb)
  from public.ecrans e
  join public.commandes c on c.restaurant_id = e.restaurant_id
  left join public.parametres_restaurants pr on pr.restaurant_id = e.restaurant_id
  where e.id = ecran
    and c.jour_service >= public.jour_service(e.restaurant_id) - 1
    and (c.statut in ('nouvelle', 'en_preparation')
      or (c.statut = 'prete' and (e.type = 'comptoir'
        or c.prete_le > now() - make_interval(mins => case
             when (e.parametres ->> 'dureePrete') ~ '^[0-9]{1,3}$'
               then least(greatest((e.parametres ->> 'dureePrete')::integer, 1), 120)
             else 10 end))));
$$;

create or replace function public.flux_ecran(ecran uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e record;
  r record;
  appareil uuid := prive.appareil_courant();
  blocage text;
  taches jsonb := '[]';
  commandes jsonb := '[]';
begin
  select ec.* into e from public.ecrans ec where ec.id = ecran;
  if e.id is null or not prive.peut_utiliser_ecran(ecran) then
    raise exception 'Écran introuvable' using errcode = 'P0002';
  end if;
  -- Indicateur de connexion de l'appareil (au plus une écriture toutes les 20 secondes).
  if appareil is not null and e.appareil_id = appareil then
    update public.appareils set derniere_activite_le = now()
    where id = appareil and (derniere_activite_le is null or derniere_activite_le < now() - interval '20 seconds');
  end if;
  select re.nom, re.logo_chemin, re.couleur_principale into r from public.restaurants re where re.id = e.restaurant_id;

  blocage := case
    when not e.actif then 'Cet écran est désactivé.'
    when not prive.ecran_utilisable(ecran) then 'Cet écran n''est pas inclus dans votre formule.'
  end;

  if blocage is null and e.type in ('comptoir', 'statut_client') then
    commandes := prive.commandes_ecran(ecran);
  elsif blocage is null then
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', t.id, 'commande_id', c.id, 'numero', c.numero, 'mode', c.mode,
        'emplacement', c.emplacement, 'prenom_client', c.prenom_client,
        'instructions_commande', c.instructions, 'commande_recue_le', c.validee_le,
        'statut_commande', c.statut,
        'produit', l.nom_produit, 'variante', l.nom_variante, 'instructions', l.instructions,
        'options', coalesce((select jsonb_agg(jsonb_build_object('nom', o.nom_choix, 'quantite', o.quantite)
                              order by o.etape_titre, o.nom_choix)
                             from public.options_lignes_commande o where o.ligne_id = l.id), '[]'::jsonb),
        'quantite', t.quantite, 'quantite_prete', t.quantite_prete, 'statut', t.statut,
        'poste', case when po.id is null then null
                 else jsonb_build_object('id', po.id, 'nom', po.nom, 'couleur', po.couleur) end,
        'recue_le', t.recue_le,
        'estimee_le', case when c.temps_estime_minutes is not null
                       then c.validee_le + make_interval(mins => c.temps_estime_minutes) end)
        order by c.validee_le, c.numero, l.position, po.position nulls first), '[]'::jsonb)
    into taches
    from public.taches_preparation t
    join public.commandes c on c.id = t.commande_id
    join public.lignes_commande l on l.id = t.ligne_id
    left join public.postes_preparation po on po.id = t.poste_id
    where t.restaurant_id = e.restaurant_id
      and c.statut in ('nouvelle', 'en_preparation')
      and t.statut <> 'annulee'
      and prive.ecran_couvre(ecran, t.poste_id, t.categorie_id);
  end if;

  return jsonb_build_object(
    'ecran', jsonb_build_object('id', e.id, 'restaurant_id', e.restaurant_id, 'nom', e.nom, 'type', e.type,
      'affichage', e.affichage, 'orientation', e.orientation, 'parametres', e.parametres),
    'restaurant', jsonb_build_object('nom', r.nom, 'logo_chemin', r.logo_chemin, 'couleur', r.couleur_principale),
    'rush_jusqu_au', (select max(pr.fin) from public.periodes_rush pr
                      where pr.restaurant_id = e.restaurant_id and now() >= pr.debut and now() < pr.fin
                        and prive.fonctionnalite_active(e.restaurant_id, 'temps_avances')),
    'appareil', appareil is not null and e.appareil_id = appareil,
    'bloque', blocage,
    'maintenant', now(),
    'taches', taches,
    'commandes', commandes);
end;
$$;

-- Remise au client depuis l'écran comptoir : « Servie » sur place, « Récupérée » sinon.
create or replace function public.remettre_commande(commande uuid, ecran uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  appareil uuid := prive.appareil_courant();
  nouveau public.statut_commande;
begin
  select co.id, co.restaurant_id, co.statut, co.mode into c from public.commandes co where co.id = commande for update;
  if c.id is null or not (
      prive.a_permission(c.restaurant_id, 'commandes.creer')
      or (ecran is not null and appareil is not null and exists (
        select 1 from public.ecrans e where e.id = ecran and e.restaurant_id = c.restaurant_id
          and e.type = 'comptoir' and e.appareil_id = appareil and prive.ecran_utilisable(e.id)))) then
    raise exception 'Commande introuvable' using errcode = 'P0002';
  end if;
  if c.statut <> 'prete' then
    raise exception 'Cette commande n''est pas prête' using errcode = '22023';
  end if;
  nouveau := case when c.mode = 'sur_place' then 'servie' else 'recuperee' end;
  update public.commandes set statut = nouveau, terminee_le = now() where id = commande;
  update public.lignes_commande set statut = 'prete' where commande_id = commande and statut <> 'annulee';
  insert into public.historique_commandes (restaurant_id, commande_id, evenement, ancien, nouveau)
  values (c.restaurant_id, commande, 'statut', 'prete', nouveau::text);
end;
$$;

revoke execute on function prive.temps_tache(uuid) from public;
revoke execute on function prive.majoration_rush(uuid, uuid, integer) from public;
revoke execute on function prive.estimer_commande(uuid) from public;
revoke execute on function prive.reestimer_apres_tache() from public;
revoke execute on function prive.commandes_ecran(uuid) from public;
revoke execute on function public.demarrer_rush(uuid, integer, integer, integer, uuid[]) from public, anon;
revoke execute on function public.arreter_rush(uuid) from public, anon;
revoke execute on function public.moyennes_preparation(uuid) from public, anon;
revoke execute on function public.remettre_commande(uuid, uuid) from public, anon;
grant execute on function public.demarrer_rush(uuid, integer, integer, integer, uuid[]) to authenticated;
grant execute on function public.arreter_rush(uuid) to authenticated;
grant execute on function public.moyennes_preparation(uuid) to authenticated;
grant execute on function public.remettre_commande(uuid, uuid) to authenticated;

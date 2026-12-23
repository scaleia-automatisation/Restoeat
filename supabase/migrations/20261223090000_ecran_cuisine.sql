-- =============================================================================
-- Écran de préparation : paiement, origine, ordre des choix (R11.8, R11.13 à R11.17).
-- - Chaque commande dit si elle est payée et si elle vient de la marketplace (jamais de montant).
-- - Les choix d'un produit gardent l'ordre dans lequel ils ont été touchés.
-- - Un paiement prévient les écrans en temps réel.
-- - Les commandes oubliées des jours passés n'encombrent plus l'écran (elles restent dans « Commandes »).
-- =============================================================================

-- Rang d'enregistrement : les choix sont insérés dans l'ordre reçu, donc l'ordre de clic.
alter table public.options_lignes_commande add column ordre bigint generated always as identity;

create or replace function prive.signaler_paiement_aux_ecrans()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.taches_preparation set maj_le = now()
  where commande_id = new.id and statut <> 'annulee';
  return null;
end;
$$;
revoke execute on function prive.signaler_paiement_aux_ecrans() from public;

create trigger commandes_paiement_ecrans after update of statut_paiement on public.commandes
  for each row when (old.statut_paiement is distinct from new.statut_paiement
    and new.statut in ('nouvelle', 'en_preparation'))
  execute function prive.signaler_paiement_aux_ecrans();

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
  jour date;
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
    jour := public.jour_service(e.restaurant_id);
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', t.id, 'commande_id', c.id, 'numero', c.numero, 'mode', c.mode,
        'emplacement', c.emplacement, 'prenom_client', c.prenom_client,
        'instructions_commande', c.instructions, 'commande_recue_le', arrivee.le,
        'statut_commande', c.statut, 'statut_paiement', c.statut_paiement, 'origine', c.origine,
        'produit', l.nom_produit, 'variante', l.nom_variante, 'instructions', l.instructions,
        'options', coalesce((select jsonb_agg(jsonb_build_object('etape', o.etape_titre, 'nom', o.nom_choix,
                              'quantite', o.quantite) order by o.ordre)
                             from public.options_lignes_commande o where o.ligne_id = l.id), '[]'::jsonb),
        'quantite', t.quantite, 'quantite_prete', t.quantite_prete, 'statut', t.statut,
        'poste', case when po.id is null then null
                 else jsonb_build_object('id', po.id, 'nom', po.nom, 'couleur', po.couleur) end,
        'recue_le', t.recue_le,
        'estimee_le', case when c.temps_estime_minutes is not null
                       then c.validee_le + make_interval(mins => c.temps_estime_minutes) end)
        order by arrivee.le, c.cree_le, c.numero, l.position, po.position nulls first), '[]'::jsonb)
    into taches
    from public.taches_preparation t
    join public.commandes c on c.id = t.commande_id
    join public.lignes_commande l on l.id = t.ligne_id
    left join public.postes_preparation po on po.id = t.poste_id
    -- Une commande programmée compte à partir de son lancement, pas de sa saisie (R11.8).
    cross join lateral (select case when c.programmee_pour is null then c.validee_le
                                    else greatest(c.validee_le, t.recue_le) end as le) arrivee
    where t.restaurant_id = e.restaurant_id
      and c.statut in ('nouvelle', 'en_preparation')
      and t.statut <> 'annulee'
      -- Les oublis des jours passés quittent l'écran ; une commande récente reste au changement de journée.
      and (public.jour_service(e.restaurant_id, t.recue_le) >= jour or t.recue_le > now() - interval '3 hours')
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
    -- Croix de suppression : seulement pour un compte qui a le droit d'annuler (jamais un appareil).
    'peut_supprimer', prive.a_permission(e.restaurant_id, 'commandes.creer')
      and prive.a_permission(e.restaurant_id, 'commandes.annuler'),
    'maintenant', now(),
    'taches', taches,
    'commandes', commandes);
end;
$$;

-- Écran comptoir : heure d'enregistrement de chaque commande.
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
    and (c.statut in ('nouvelle', 'en_preparation')
      or (c.statut = 'prete' and (e.type = 'comptoir'
        or c.prete_le > now() - make_interval(mins => case
             when (e.parametres ->> 'dureePrete') ~ '^[0-9]{1,3}$'
               then least(greatest((e.parametres ->> 'dureePrete')::integer, 1), 120)
             else 10 end))));
$$;

-- Contenu ouvert depuis le comptoir : même ordre de clic que la cuisine.
create or replace function public.contenu_commande_ecran(commande uuid, ecran uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  contenu jsonb;
begin
  if not prive.peut_utiliser_ecran(ecran) or not prive.ecran_utilisable(ecran) then
    raise exception 'Écran introuvable' using errcode = 'P0002';
  end if;

  select jsonb_build_object(
      'id', c.id,
      'recue_le', c.validee_le,
      'programmee_pour', c.programmee_pour,
      'fuseau', r.fuseau_horaire,
      'instructions', c.instructions,
      'lignes', coalesce((
        select jsonb_agg(jsonb_build_object(
            'id', l.id, 'quantite', l.quantite, 'produit', l.nom_produit, 'variante', l.nom_variante,
            'instructions', l.instructions, 'statut', l.statut,
            'options', coalesce((
              select jsonb_agg(jsonb_build_object('etape', o.etape_titre, 'nom', o.nom_choix, 'quantite', o.quantite)
                order by o.ordre)
              from public.options_lignes_commande o where o.ligne_id = l.id), '[]'::jsonb))
          order by l.position)
        from public.lignes_commande l
        where l.commande_id = c.id and l.statut <> 'annulee'), '[]'::jsonb))
  into contenu
  from public.ecrans e
  join public.commandes c on c.restaurant_id = e.restaurant_id
  join public.restaurants r on r.id = e.restaurant_id
  where e.id = contenu_commande_ecran.ecran and e.type = 'comptoir'
    and c.id = contenu_commande_ecran.commande and c.statut in ('nouvelle', 'en_preparation', 'prete');

  if contenu is null then
    raise exception 'Cette commande n''est plus en cours' using errcode = 'P0002';
  end if;
  return contenu;
end;
$$;

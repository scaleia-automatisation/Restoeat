-- =============================================================================
-- Écran comptoir : onglet « Programmées » (R11.21), paiement, « Voir » et « Encaisser » (R11.22).
-- jours_comptoir renvoie aussi les commandes à une heure demandée, pas encore remises,
-- d'aujourd'hui et des jours suivants, dans l'ordre de l'heure. Lecture seule.
-- L'heure demandée est `programmee_pour`, ou `heure_souhaitee` (caisse) quand cette
-- colonne existe. Cette colonne et `numero_affiche` (numéro par mode, « L12 ») sont lues par leur
-- nom pour ne pas dépendre de l'ordre des migrations.
-- `paiements` donne l'état payé ou non de chaque commande, et `peut_encaisser` le droit du compte.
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
      'programmees', '[]'::jsonb, 'paiements', '{}'::jsonb, 'peut_encaisser', false);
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

-- « Voir » : contenu d'une commande depuis l'écran comptoir, même pas encore lancée ou déjà remise.
-- Mêmes accès que l'écran, jamais le nom, le téléphone ni les montants.
create or replace function public.contenu_commande_comptoir(commande uuid, ecran uuid)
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
      'recue_le', coalesce(c.validee_le, c.cree_le),
      'programmee_pour', c.programmee_pour,
      'fuseau', r.fuseau_horaire,
      'instructions', c.instructions,
      'lignes', coalesce((
        select jsonb_agg(jsonb_build_object(
            'id', l.id, 'quantite', l.quantite, 'produit', l.nom_produit, 'variante', l.nom_variante,
            'instructions', l.instructions, 'statut', l.statut,
            -- Ordre de clic du client quand il est enregistré (colonne `ordre`), sinon par étape.
            'options', coalesce((
              select jsonb_agg(jsonb_build_object('etape', o.etape_titre, 'nom', o.nom_choix, 'quantite', o.quantite)
                order by (to_jsonb(o) ->> 'ordre')::integer, o.etape_titre, o.nom_choix)
              from public.options_lignes_commande o where o.ligne_id = l.id), '[]'::jsonb))
          order by l.position)
        from public.lignes_commande l
        where l.commande_id = c.id and l.statut <> 'annulee'), '[]'::jsonb))
  into contenu
  from public.ecrans e
  join public.commandes c on c.restaurant_id = e.restaurant_id
  join public.restaurants r on r.id = e.restaurant_id
  where e.id = contenu_commande_comptoir.ecran and e.type = 'comptoir' and e.actif
    and c.id = contenu_commande_comptoir.commande and c.statut <> 'annulee'
    -- Seulement ce que l'écran affiche : les commandes en cours et celles remises hier ou aujourd'hui.
    and (c.statut not in ('servie', 'recuperee')
      or c.jour_service >= public.jour_service(e.restaurant_id) - 1);

  if contenu is null then
    raise exception 'Cette commande n''est plus affichée' using errcode = 'P0002';
  end if;
  return contenu;
end;
$$;

revoke execute on function public.contenu_commande_comptoir(uuid, uuid) from public, anon;
grant execute on function public.contenu_commande_comptoir(uuid, uuid) to authenticated;

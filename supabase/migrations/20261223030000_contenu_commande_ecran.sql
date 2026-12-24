-- =============================================================================
-- Écran comptoir : ouvrir une commande pour voir son contenu (R11.12).
-- Lecture seule. Mêmes accès que l'écran lui-même (employé autorisé ou appareil
-- appairé), jamais le nom, le téléphone ni les montants.
-- =============================================================================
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
                order by o.etape_titre, o.nom_choix)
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

revoke execute on function public.contenu_commande_ecran(uuid, uuid) from public, anon;
grant execute on function public.contenu_commande_ecran(uuid, uuid) to authenticated;

-- =============================================================================
-- Correctif B23 (trouvé en préparant les données de test) : la commande de test de
-- l'assistant prenait le premier produit de la carte, même s'il demande un choix
-- obligatoire (cuisson...) ou s'il est en rupture : la commande était alors refusée.
-- Elle prend désormais le premier produit commandable tel quel.
-- =============================================================================

create or replace function public.creer_commande_test(restaurant uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  produit uuid;
  mode_choisi public.mode_commande;
  resultat record;
begin
  if restaurant is null or not prive.a_permission(restaurant, 'parametres.modifier') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if not exists (select 1 from public.produits x
                 where x.restaurant_id = restaurant and x.actif and x.archive_le is null) then
    raise exception 'Ajoutez d''abord un produit à votre carte' using errcode = '22023';
  end if;
  select x.id into produit from public.produits x
  where x.restaurant_id = restaurant and x.actif and x.archive_le is null
    and not exists (select 1 from public.etapes_composition e
                    where e.produit_id = x.id and (e.obligatoire or e.choix_min > 0))
    and x.id not in (select i.cible_id from prive.elements_indisponibles(restaurant, now()) i
                     where i.cible_id is not null)
  order by x.position, x.cree_le, x.nom, x.id
  limit 1;
  if produit is null then
    raise exception 'Aucun produit commandable sans choix obligatoire : ajoutez-en un simple (une boisson par exemple)'
      using errcode = '22023';
  end if;
  select m.mode into mode_choisi from public.modes_commande m
  where m.restaurant_id = restaurant and m.actif and m.mode in ('sur_place', 'emporter')
  order by m.mode = 'sur_place' desc limit 1;
  if mode_choisi is null then
    raise exception 'Activez le sur place ou la vente à emporter' using errcode = '22023';
  end if;
  select * into resultat from prive.enregistrer_commande(restaurant, jsonb_build_object(
    'cle', 'test:' || gen_random_uuid(), 'mode', mode_choisi,
    'client', jsonb_build_object('prenom', 'Test'),
    'instructions', 'COMMANDE DE TEST : ne pas préparer',
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', produit, 'quantite', 1))), 'caisse');
  update public.commandes set test = true where id = resultat.id;
  return jsonb_build_object('id', resultat.id, 'numero', resultat.numero);
end;
$$;

revoke execute on function public.creer_commande_test(uuid) from public, anon;
grant execute on function public.creer_commande_test(uuid) to authenticated;

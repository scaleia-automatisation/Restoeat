-- =============================================================================
-- Historique des commandes (R8.12) : le chiffre d'affaires se détaille en payé,
-- non payé et remboursé (payé + non payé + remboursé = chiffre d'affaires).
-- Une commande remboursée en entier n'est pas « non payée » : plus rien n'est dû.
-- =============================================================================
create or replace function public.historique_periode(restaurant uuid, debut date, fin date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  montants boolean;
  fuseau text;
  resultat jsonb;
begin
  if restaurant is null or not prive.a_permission(restaurant, 'commandes.creer') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if debut is null or fin is null or fin < debut or fin - debut > 400 then
    raise exception 'Période invalide' using errcode = '22023';
  end if;
  montants := prive.a_permission(restaurant, 'tableau_de_bord.voir')
           or prive.a_permission(restaurant, 'statistiques.voir');
  select r.fuseau_horaire into fuseau from public.restaurants r where r.id = restaurant;

  with cmd as (
    select c.jour_service, c.total - c.remise as net, c.statut <> 'annulee' as valide,
      greatest(least(c.montant_paye - c.montant_rembourse, c.total - c.remise), 0) as paye,
      c.statut_paiement = 'remboursee' as remboursee,
      extract(hour from c.cree_le at time zone fuseau)::integer as heure
    from public.commandes c
    where c.restaurant_id = restaurant and c.jour_service between debut and fin and not c.test
  ),
  jours as (
    select jour_service, count(*) filter (where valide) as commandes,
      count(*) filter (where not valide) as annulees,
      coalesce(sum(net) filter (where valide), 0) as chiffre,
      coalesce(sum(paye) filter (where valide), 0) as paye,
      coalesce(sum(net - paye) filter (where valide and not remboursee), 0) as non_paye,
      coalesce(sum(net - paye) filter (where valide and remboursee), 0) as rembourse
    from cmd group by jour_service
  ),
  heures as (
    select h.heure, count(cmd.heure) as nombre
    from generate_series(0, 23) h(heure) left join cmd on cmd.heure = h.heure and cmd.valide
    group by h.heure
  ),
  -- Toutes les tranches de 2 heures (11 h-13 h, 12 h-14 h…) ; à égalité, celle dont la
  -- première heure est la plus chargée, puis la plus tôt.
  tranches as (
    select a.heure, a.nombre + b.nombre as nombre, a.nombre as premiere
    from heures a join heures b on b.heure = (a.heure + 1) % 24
  )
  select jsonb_build_object(
    'montants_visibles', montants,
    'commandes', coalesce((select sum(commandes) from jours), 0),
    'annulees', coalesce((select sum(annulees) from jours), 0),
    'chiffre_affaires', case when montants then coalesce((select sum(chiffre) from jours), 0) end,
    'paye', case when montants then coalesce((select sum(paye) from jours), 0) end,
    'non_paye', case when montants then coalesce((select sum(non_paye) from jours), 0) end,
    'rembourse', case when montants then coalesce((select sum(rembourse) from jours), 0) end,
    'panier_moyen', case when montants then
      coalesce((select round(sum(chiffre) / nullif(sum(commandes), 0)) from jours), 0) end,
    'tranche', (select jsonb_build_object('heure', t.heure, 'commandes', t.nombre) from tranches t
                where t.nombre > 0 order by t.nombre desc, t.premiere desc, t.heure limit 1),
    'jours', coalesce((select jsonb_agg(jsonb_build_object('jour', j.jour_service, 'commandes', j.commandes,
        'annulees', j.annulees, 'chiffre_affaires', case when montants then j.chiffre end)
        order by j.jour_service desc) from jours j), '[]'::jsonb)
  ) into resultat;
  return resultat;
end;
$$;

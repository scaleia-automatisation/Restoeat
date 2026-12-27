-- =============================================================================
-- Langues de la borne (R17.24) : choisies par le restaurant, puis par le client à l'accueil.
-- Additive : aucune donnée supprimée. L'application déjà en ligne continue de fonctionner.
-- =============================================================================

-- null : pas encore choisies ; l'application propose alors les langues du pays.
alter table public.parametres_restaurants
  add column langues_borne text[]
  check (array_to_string(langues_borne, ',') ~ '^[a-z]{2,3}(,[a-z]{2,3}){0,19}$');
grant update (langues_borne) on public.parametres_restaurants to authenticated;

create or replace function public.reglages_borne(slug_restaurant text, jeton_borne text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'autorisee', prive.borne_autorisee(r.id, jeton_borne),
    'fidelite', p.fidelite_depuis is not null,
    'langues', p.langues_borne,
    'moyens', coalesce((select jsonb_agg(m.code order by m.position) from public.moyens_paiement m
                        where m.restaurant_id = r.id and m.actif), '[]'::jsonb))
  from public.restaurants r join public.parametres_restaurants p on p.restaurant_id = r.id
  where r.slug = slug_restaurant and prive.visible_marketplace(r.id);
$$;

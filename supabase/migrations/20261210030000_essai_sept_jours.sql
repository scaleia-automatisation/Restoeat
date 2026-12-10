-- =============================================================================
-- Essai gratuit ramené à 7 jours (R2.7, tranché par le fondateur le 10 décembre 2026)
-- Les essais déjà en cours gardent leur date de fin.
-- =============================================================================
create or replace function prive.creer_abonnement_essai()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.abonnements (restaurant_id, plan_id, statut, periode_fin)
  select new.id, p.id, 'essai', now() + interval '7 days'
  from public.plans_tarifaires p where p.code = 'premium';
  return new;
end;
$$;

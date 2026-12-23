-- =============================================================================
-- Caisses synchronisées en temps réel (R10.5) : chaque commande créée, modifiée ou payée
-- prévient toutes les caisses ouvertes du restaurant. La RLS de public.commandes s'applique :
-- seuls les membres du restaurant reçoivent le signal.
-- =============================================================================
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'commandes') then
    alter publication supabase_realtime add table public.commandes;
  end if;
end;
$$;

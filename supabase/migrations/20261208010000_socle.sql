-- =============================================================================
-- Bloc B0 : socle de la base de données Restoeat
-- - Schéma « prive » pour les fonctions de sécurité (non exposé par l'API)
-- - Déclencheur standard de mise à jour de « maj_le »
-- - Fonction de contrôle : aucune table publique sans RLS
-- Voir docs/DATABASE.md et docs/SECURITY.md.
-- =============================================================================

create schema if not exists prive;

-- Le schéma prive n'est accessible ni aux visiteurs ni aux utilisateurs connectés :
-- ses fonctions sont appelées uniquement depuis les politiques RLS et les fonctions métier.
revoke all on schema prive from public;
revoke all on schema prive from anon, authenticated;
grant usage on schema prive to service_role;

-- Par défaut, toute nouvelle fonction du schéma public n'est pas exécutable par tout le monde :
-- chaque fonction exposée devra recevoir ses droits explicitement.
alter default privileges in schema public revoke execute on functions from public;
alter default privileges in schema prive revoke execute on functions from public;

-- -----------------------------------------------------------------------------
-- Mise à jour automatique de la colonne maj_le
-- -----------------------------------------------------------------------------
create or replace function prive.definir_maj_le()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.maj_le := now();
  return new;
end;
$$;

comment on function prive.definir_maj_le() is
  'Déclencheur BEFORE UPDATE : renseigne maj_le avec l''heure de la modification.';

-- -----------------------------------------------------------------------------
-- Contrôle de sécurité : tables du schéma public sans RLS
-- Utilisée par les tests automatiques (supabase/tests). Doit toujours renvoyer zéro ligne.
-- -----------------------------------------------------------------------------
create or replace function prive.tables_publiques_sans_rls()
returns table (nom_table text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.relname::text
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p')
    and not c.relrowsecurity
  order by 1;
$$;

revoke execute on function prive.tables_publiques_sans_rls() from public;
grant execute on function prive.tables_publiques_sans_rls() to service_role;

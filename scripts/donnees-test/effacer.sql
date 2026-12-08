-- =============================================================================
-- Efface TOUTES les données de test créées par scripts/donnees-test/creer.sql
-- (et tout ce qui a été fait ensuite dans les restaurants [TEST] pendant les essais).
--
-- Ce qui est effacé :
--   - les restaurants dont le nom commence par « [TEST] » ou créés par un compte de test
--     (restaurants de démonstration compris), leur organisation et tout leur contenu
--     (carte, commandes, encaissements, clôtures, journaux...) ;
--   - les comptes marqués "donnees_test": true (e-mails @test.restoeat.local et identifiants test-...).
-- Rien d'autre n'est touché : les vrais restaurants gardent leurs données et leurs journaux.
--
-- Les journaux, encaissements et clôtures sont normalement impossibles à effacer (protection
-- anti-fraude) : ce fichier désactive ces protections le temps de sa transaction seulement.
-- À lancer dans l'éditeur SQL de Supabase, ou : node scripts/donnees-test/effacer.mjs
-- =============================================================================

begin;

create temporary table test_utilisateurs on commit drop as
  select id from auth.users where raw_user_meta_data ->> 'donnees_test' = 'true';
-- Restaurants [TEST], et ceux créés par un compte de test (dont les restaurants de démonstration
-- de la marketplace, scripts/donnees-test/demo/).
create temporary table test_restaurants on commit drop as
  select id, organisation_id from public.restaurants
  where nom like '[TEST]%' or cree_par in (select id from pg_temp.test_utilisateurs);

-- Une organisation qui a aussi un vrai restaurant n'est jamais effacée.
create temporary table test_organisations on commit drop as
  select distinct t.organisation_id as id from pg_temp.test_restaurants t
  where not exists (select 1 from public.restaurants r
                    where r.organisation_id = t.organisation_id
                      and r.id not in (select id from pg_temp.test_restaurants));

-- Les protections (déclencheurs) sont suspendues jusqu'à la fin de la transaction.
set local session_replication_role = replica;

do $$
declare
  t record;
begin
  -- 0. Les essais de connexion et de code employé des comptes de test (gardés sous forme d'empreinte).
  delete from public.tentatives_connexion
  where cle_empreinte in (
    select encode(extensions.digest('pin:' || e.id::text, 'sha256'), 'hex') from public.employes e
    where e.restaurant_id in (select id from pg_temp.test_restaurants)
       or e.utilisateur_id in (select id from pg_temp.test_utilisateurs)
    union all
    select encode(extensions.digest(lower(u.email), 'sha256'), 'hex') from auth.users u
    where u.id in (select id from pg_temp.test_utilisateurs)
    union all
    select encode(extensions.digest(lower(u.identifiant), 'sha256'), 'hex') from public.utilisateurs u
    where u.id in (select id from pg_temp.test_utilisateurs) and u.identifiant is not null);

  -- 1. Tout ce qui appartient aux restaurants de test.
  for t in
    select c.table_name from information_schema.columns c
    join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name
    where c.table_schema = 'public' and c.column_name = 'restaurant_id' and x.table_type = 'BASE TABLE'
  loop
    execute format('delete from public.%I where restaurant_id in (select id from pg_temp.test_restaurants)',
      t.table_name);
  end loop;
  delete from public.restaurants where id in (select id from pg_temp.test_restaurants);
  delete from public.produits_organisation where organisation_id in (select id from pg_temp.test_organisations);
  delete from public.utilisateurs_roles where organisation_id in (select id from pg_temp.test_organisations);
  delete from public.organisations where id in (select id from pg_temp.test_organisations);

  -- 2. Les traces des comptes de test ailleurs : effacées si elles leur appartiennent,
  --    sinon le lien vers le compte est retiré (comme pour un compte anonymisé).
  for t in
    select c.conrelid::regclass as nom_table, a.attname as colonne, c.confdeltype as regle
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'public.utilisateurs'::regclass
  loop
    if t.regle = 'c' then
      execute format('delete from %s where %I in (select id from pg_temp.test_utilisateurs)',
        t.nom_table, t.colonne);
    else
      execute format('update %s set %I = null where %I in (select id from pg_temp.test_utilisateurs)',
        t.nom_table, t.colonne, t.colonne);
    end if;
  end loop;
  delete from public.journaux_activite
  where restaurant_id is null and acteur_id in (select id from pg_temp.test_utilisateurs);
  delete from public.utilisateurs where id in (select id from pg_temp.test_utilisateurs);
end $$;

-- 3. Les comptes de connexion (les sessions et facteurs liés partent avec eux).
set local session_replication_role = origin;
delete from auth.users where id in (select id from pg_temp.test_utilisateurs);

-- Contrôle : tout doit être à zéro.
select
  (select count(*) from public.restaurants r where r.nom like '[TEST]%' or exists (
     select 1 from auth.users u where u.id = r.cree_par and u.raw_user_meta_data ->> 'donnees_test' = 'true'))
    as restaurants_test_restants,
  (select count(*) from auth.users where raw_user_meta_data ->> 'donnees_test' = 'true') as comptes_test_restants;

commit;

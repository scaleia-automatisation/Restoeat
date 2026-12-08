-- =============================================================================
-- Efface les restaurants de DÉMONSTRATION de la marketplace et leurs comptes propriétaires,
-- et rien d'autre (les restaurants [TEST] et les autres comptes de test restent).
-- Lancé par scripts/donnees-test/demo/demo.mjs avant de recréer la démonstration.
--
-- Périmètre : les comptes marqués "donnees_test": true ET "demo": true, et les restaurants
-- qu'ils ont créés. Même méthode que scripts/donnees-test/effacer.sql (qui efface aussi la
-- démonstration avec le reste), écrite en un seul bloc pour passer par la connexion directe.
-- Les déclencheurs anti-fraude (journaux, encaissements, clôtures...) sont désactivés le temps
-- du bloc seulement : tout se passe dans une transaction, ils sont réactivés à la fin et un échec
-- annule tout. (La connexion directe ne permet pas « session_replication_role ».)
-- =============================================================================
do $efface$
declare
  t record;
  protections constant text[][] := array[
    ['journaux_activite', 'journaux_activite_ajout_seul'],
    ['paiements_abonnements', 'paiements_abonnements_ajout_seul'],
    ['historique_suspensions', 'historique_suspensions_ajout_seul'],
    ['categories', 'categories_suppression_si_vide'],
    ['encaissements', 'encaissements_inalterables'],
    ['paiements_commandes', 'paiements_commandes_inalterables'],
    ['remboursements', 'remboursements_inalterables'],
    ['tickets', 'tickets_inalterables'],
    ['clotures_caisse', 'clotures_inalterables'],
    ['validations_preparation', 'validations_preparation_immuables']];
  i integer;
begin
  create temporary table demo_utilisateurs on commit drop as
    select id from auth.users
    where raw_user_meta_data ->> 'donnees_test' = 'true' and raw_user_meta_data ->> 'demo' = 'true';
  create temporary table demo_restaurants on commit drop as
    select id, organisation_id from public.restaurants
    where cree_par in (select id from pg_temp.demo_utilisateurs);
  -- Une organisation qui a aussi un autre restaurant n'est jamais effacée.
  create temporary table demo_organisations on commit drop as
    select distinct d.organisation_id as id from pg_temp.demo_restaurants d
    where not exists (select 1 from public.restaurants r where r.organisation_id = d.organisation_id
                      and r.id not in (select id from pg_temp.demo_restaurants));

  for i in 1 .. array_length(protections, 1) loop
    execute format('alter table public.%I disable trigger %I', protections[i][1], protections[i][2]);
  end loop;

  delete from public.tentatives_connexion
  where cle_empreinte in (
    select encode(extensions.digest('pin:' || e.id::text, 'sha256'), 'hex') from public.employes e
    where e.restaurant_id in (select id from pg_temp.demo_restaurants)
       or e.utilisateur_id in (select id from pg_temp.demo_utilisateurs)
    union all
    select encode(extensions.digest(lower(u.email), 'sha256'), 'hex') from auth.users u
    where u.id in (select id from pg_temp.demo_utilisateurs));

  -- Le contenu des restaurants part avec eux (clés étrangères « on delete cascade »).
  delete from public.journaux_activite where restaurant_id in (select id from pg_temp.demo_restaurants);
  delete from public.restaurants where id in (select id from pg_temp.demo_restaurants);
  delete from public.produits_organisation where organisation_id in (select id from pg_temp.demo_organisations);
  delete from public.utilisateurs_roles where organisation_id in (select id from pg_temp.demo_organisations);
  delete from public.organisations where id in (select id from pg_temp.demo_organisations);

  for t in
    select c.conrelid::regclass as nom_table, a.attname as colonne, c.confdeltype as regle
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f' and c.confrelid = 'public.utilisateurs'::regclass
  loop
    if t.regle = 'c' then
      execute format('delete from %s where %I in (select id from pg_temp.demo_utilisateurs)',
        t.nom_table, t.colonne);
    else
      execute format('update %s set %I = null where %I in (select id from pg_temp.demo_utilisateurs)',
        t.nom_table, t.colonne, t.colonne);
    end if;
  end loop;
  delete from public.journaux_activite
  where restaurant_id is null and acteur_id in (select id from pg_temp.demo_utilisateurs);
  delete from public.utilisateurs where id in (select id from pg_temp.demo_utilisateurs);

  delete from auth.users where id in (select id from pg_temp.demo_utilisateurs);

  for i in 1 .. array_length(protections, 1) loop
    execute format('alter table public.%I enable trigger %I', protections[i][1], protections[i][2]);
  end loop;
  drop table pg_temp.demo_organisations, pg_temp.demo_restaurants, pg_temp.demo_utilisateurs;
end
$efface$;

-- Bloc B24 : audit de sécurité automatique du schéma. Chaque nouvelle migration doit
-- respecter ces invariants (docs/SECURITY.md) ; ce test échoue sinon.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(7);

select is(
  (select coalesce(string_agg(c.relname, ', ' order by c.relname), '')
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity),
  '', 'Toutes les tables publiques ont la sécurité par ligne (RLS)');

select is(
  (select coalesce(string_agg(n.nspname || '.' || p.proname, ', ' order by p.proname), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'prive') and p.prosecdef
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  '', 'Toute fonction SECURITY DEFINER fixe son search_path');

select ok(not has_schema_privilege('anon', 'prive', 'usage'), 'Les visiteurs n''accèdent pas au schéma privé');
select ok(not has_schema_privilege('authenticated', 'prive', 'create'), 'Personne ne crée d''objet dans le schéma privé');

-- Fonctions publiques ouvertes aux visiteurs : uniquement la marketplace, le suivi, les QR codes et la borne.
select is(
  (select coalesce(string_agg(p.proname, ', ' order by p.proname), '')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
     and p.proname not in ('borne_restaurant', 'carte_qr', 'commander_a_la_borne', 'commander_en_ligne', 'commander_par_qr', 'creneaux_commande',
       'deposer_demande_rgpd', 'informations_legales',
       'marketplace_accueil', 'marketplace_lieux', 'marketplace_restaurants', 'noter_envoi_contact', 'produit_vitrine', 'produit_sur_place', 'reglages_borne', 'restaurant_ouvert',
       'mes_points_fidelite', 'suivi_commande', 'verifier_code_promo', 'vitrine_restaurant', 'vitrine_sur_place')
     -- Fonctions des extensions installées dans public (aucune donnée).
     and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')),
  '', 'Les visiteurs n''appellent que les fonctions publiques prévues');

select is(
  (select coalesce(string_agg(distinct c.relname, ', ' order by c.relname), '')
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'v', 'p')
     and (has_table_privilege('anon', c.oid, 'insert') or has_table_privilege('anon', c.oid, 'update')
          or has_table_privilege('anon', c.oid, 'delete') or has_table_privilege('anon', c.oid, 'truncate'))),
  '', 'Les visiteurs n''écrivent dans aucune table');

select is(
  (select coalesce(string_agg(c.relname, ', ' order by c.relname), '')
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'v', 'p') and has_table_privilege('anon', c.oid, 'select')
     and c.relname not in ('categories_cuisine', 'fonctionnalites', 'plans_fonctionnalites', 'plans_tarifaires',
       'prix_plans', 'villes')),
  '', 'Les visiteurs ne lisent que les tables de référence (formules, cuisines, villes)');

select * from finish();
rollback;

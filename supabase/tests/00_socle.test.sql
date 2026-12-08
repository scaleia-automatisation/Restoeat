-- Tests du socle (bloc B0). Lancer avec : pnpm test:db
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(7);

select has_schema('prive', 'Le schéma prive existe');

select ok(
  not has_schema_privilege('anon', 'prive', 'usage'),
  'Les visiteurs (anon) n''ont pas accès au schéma prive'
);

select ok(
  not has_function_privilege('authenticated', 'prive.tables_publiques_sans_rls()', 'execute'),
  'Les utilisateurs connectés ne peuvent pas appeler les fonctions internes non autorisées'
);

select is_empty(
  'select * from prive.tables_publiques_sans_rls()',
  'Aucune table du schéma public n''a RLS désactivé'
);

select has_function('prive', 'definir_maj_le', 'Le déclencheur maj_le existe');

-- Le déclencheur renseigne bien maj_le
create temporary table essai_maj (id int primary key, valeur text, maj_le timestamptz);
create trigger essai_maj_le before update on essai_maj
  for each row execute function prive.definir_maj_le();
insert into essai_maj values (1, 'a', null);
update essai_maj set valeur = 'b' where id = 1;
select isnt((select maj_le from essai_maj where id = 1), null, 'maj_le est renseignée à la modification');

-- Une table publique créée sans RLS est bien détectée par le contrôle
create table public.essai_sans_rls (id int);
select results_eq(
  'select nom_table from prive.tables_publiques_sans_rls()',
  array['essai_sans_rls'],
  'Le contrôle détecte une table publique sans RLS'
);

select * from finish();
rollback;

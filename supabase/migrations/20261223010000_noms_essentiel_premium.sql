-- =============================================================================
-- Les formules s'appellent Essentiel et Premium (décision du fondateur du 23 décembre 2026)
-- -----------------------------------------------------------------------------
-- - « Basic » devient « Essentiel » (24 900 FCFA), « Pro » devient « Premium » (39 900 FCFA).
-- - Prix, contenu des formules, abonnements et codes internes (essentielle, premium) inchangés.
-- - Les messages de refus de la base suivent les nouveaux noms.
-- =============================================================================

update public.plans_tarifaires set nom = 'Essentiel' where code = 'essentielle';
update public.plans_tarifaires set nom = 'Premium' where code = 'premium';

do $$
declare
  f record;
  definition text;
begin
  for f in
    select p.oid
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'prive')
      and p.prokind = 'f'
      and p.prosrc ~ '(formule|Passez en) (Pro|Basic)\M'
  loop
    definition := pg_get_functiondef(f.oid);
    definition := regexp_replace(definition, '(formule|Passez en) Pro\M', '\1 Premium', 'g');
    definition := regexp_replace(definition, '(formule|Passez en) Basic\M', '\1 Essentiel', 'g');
    execute definition;
  end loop;
end;
$$;

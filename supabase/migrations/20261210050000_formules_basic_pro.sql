-- =============================================================================
-- Formules Basic et Pro en franc CFA, livraison dans les deux (décisions du 10 décembre 2026)
-- -----------------------------------------------------------------------------
-- - « Essentielle » devient « Basic » : 24 900 FCFA par mois et par restaurant.
-- - « Premium » devient « Pro » : 39 900 FCFA par mois et par restaurant.
-- - Les codes internes (essentielle, premium) ne changent pas : rien ne casse côté données.
-- - Prix de référence en FCFA (XOF et XAF, même valeur) ; l'euro suit la parité fixe
--   1 € = 655,957 FCFA (37,96 € et 60,83 €).
-- - La livraison est incluse dans les deux formules.
-- - Les messages de refus de la base parlent de « formule Pro » / « formule Basic ».
-- =============================================================================

update public.plans_tarifaires set nom = 'Basic' where code = 'essentielle';
update public.plans_tarifaires set nom = 'Pro' where code = 'premium';

update public.prix_plans pp
set montant_mensuel = case p.code
    when 'essentielle' then case pp.devise when 'EUR' then 3796 else 24900 end
    else case pp.devise when 'EUR' then 6083 else 39900 end end
from public.plans_tarifaires p
where p.id = pp.plan_id and pp.devise in ('XOF', 'XAF', 'EUR');

insert into public.plans_fonctionnalites (plan_id, fonctionnalite_code, limite)
select p.id, 'livraison', null
from public.plans_tarifaires p
where p.code = 'essentielle'
on conflict (plan_id, fonctionnalite_code) do nothing;

-- Messages de refus : « formule Premium » → « formule Pro », « formule Essentielle » → « formule Basic ».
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
      and (p.prosrc like '%formule Premium%' or p.prosrc like '%Passez en Premium%'
           or p.prosrc like '%formule Essentielle%')
  loop
    definition := pg_get_functiondef(f.oid);
    definition := replace(definition, 'formule Premium', 'formule Pro');
    definition := replace(definition, 'Passez en Premium', 'Passez en Pro');
    definition := replace(definition, 'formule Essentielle', 'formule Basic');
    execute definition;
  end loop;
end;
$$;

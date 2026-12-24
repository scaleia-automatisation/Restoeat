-- =============================================================================
-- QTE SUP peut valoir 1 : PRIX SUP s'ajoute dès le premier article choisi (R5.11).
-- Exemple : Œuf à PRIX 0, PRIX SUP 1,00 et QTE SUP 1 coûte 1,00 au client qui en prend un.
-- Le calcul (prive.prix_choix) ne change pas, ni les réglages déjà enregistrés.
-- =============================================================================
alter table public.choix_composition
  drop constraint choix_composition_seuil_supplement_check,
  drop constraint choix_seuil_apres_quantite,
  add constraint choix_composition_seuil_supplement_check check (seuil_supplement between 1 and 99),
  add constraint choix_seuil_apres_quantite check (seuil_supplement >= quantite_incluse);

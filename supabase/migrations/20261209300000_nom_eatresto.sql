-- La plateforme s'appelle désormais Eatresto (eatresto.com).
-- Met à jour les valeurs par défaut encore égales à l'ancien nom, sans toucher à ce qu'un
-- Super Admin aurait déjà personnalisé.
update public.parametres_plateforme
set valeur = jsonb_set(valeur, '{raison_sociale}', '"Eatresto"')
where cle = 'informations_legales' and valeur->>'raison_sociale' = 'Restoeat';

update public.parametres_plateforme
set valeur = jsonb_set(valeur, '{nom}', '"Eatresto"')
where cle = 'contact_support' and valeur->>'nom' = 'Restoeat';

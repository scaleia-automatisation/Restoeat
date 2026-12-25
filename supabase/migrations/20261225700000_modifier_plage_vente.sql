-- Une plage de vente existante se modifie sur place (R6.7), au lieu d'être supprimée puis recréée.
-- La règle d'accès « disponibilites_ecriture » (permission catalogue.modifier) couvre déjà la mise à jour.
grant update (jours_semaine, heure_debut, heure_fin) on public.disponibilites_produits to authenticated;

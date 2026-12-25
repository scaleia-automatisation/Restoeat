/** Catalogue des permissions, identique à la table « permissions » (migration du bloc B2). */
export const PERMISSIONS = [
  "tableau_de_bord.voir",
  "commandes.creer",
  "commandes.annuler",
  "commandes.regrouper",
  "encaissements.enregistrer",
  "encaissements.corriger",
  "remises.accorder",
  "caisse.cloturer",
  "preparation.valider",
  "preparation.corriger",
  "catalogue.modifier",
  "catalogue.rupture",
  "horaires.modifier",
  "clients.gerer",
  "employes.gerer",
  "materiel.gerer",
  "statistiques.voir",
  "parametres.modifier",
  "abonnement.gerer",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export function estPermission(valeur: string): valeur is Permission {
  return (PERMISSIONS as readonly string[]).includes(valeur);
}

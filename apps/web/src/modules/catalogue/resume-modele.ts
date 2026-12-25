/** Ce que contient la configuration d'un produit ou d'un modèle, compté. */
export interface ContenuConfiguration {
  etapes: number;
  variantes: number;
  postes: number;
  ingredients: number;
  plages: number;
}

const PARTIES = [
  ["etapes", "étape", "étapes"],
  ["variantes", "variante", "variantes"],
  ["postes", "poste de préparation", "postes de préparation"],
  ["ingredients", "ingrédient", "ingrédients"],
  ["plages", "plage de vente", "plages de vente"],
] as const;

function parties(contenu: ContenuConfiguration): string[] {
  return PARTIES.filter(([cle]) => contenu[cle] > 0).map(
    ([cle, singulier, pluriel]) => `${contenu[cle]} ${contenu[cle] > 1 ? pluriel : singulier}`,
  );
}

/** « 3 étapes · 1 poste de préparation » ; vide si rien n'est configuré. */
export function resumeConfiguration(contenu: ContenuConfiguration): string {
  return parties(contenu).join(" · ");
}

/**
 * Ce que le produit perd en important le modèle : une partie n'est remplacée que si le modèle en a une
 * (même règle que la fonction SQL importer_modele_produit). « 3 étapes et 1 variante », ou null.
 */
export function partiesRemplacees(
  produit: ContenuConfiguration,
  modele: ContenuConfiguration,
): string | null {
  const touchees = { ...produit };
  for (const [cle] of PARTIES) if (modele[cle] === 0) touchees[cle] = 0;
  const liste = parties(touchees);
  if (liste.length === 0) return null;
  return liste.length === 1 ? liste[0]! : `${liste.slice(0, -1).join(", ")} et ${liste.at(-1)}`;
}

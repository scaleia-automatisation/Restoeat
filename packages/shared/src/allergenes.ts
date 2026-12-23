/** Les 14 allergènes à déclaration obligatoire (règlement européen 1169/2011, annexe II). */
export const ALLERGENES = [
  "gluten",
  "crustacés",
  "œufs",
  "poissons",
  "arachides",
  "soja",
  "lait",
  "fruits à coque",
  "céleri",
  "moutarde",
  "sésame",
  "sulfites",
  "lupin",
  "mollusques",
] as const;

/** Sans accents, majuscules ni pluriel : « Œuf » et « œufs » donnent la même clé. */
function cle(nom: string): string {
  return nom
    .trim()
    .toLowerCase()
    .replaceAll("œ", "oe")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/s\b/g, "");
}

const PAR_CLE = new Map<string, string>(ALLERGENES.map((nom) => [cle(nom), nom]));

/**
 * Allergènes d'un produit avec le nom de la liste quand il existe (« Arachide » devient
 * « arachides »). Un nom inconnu, saisi avant les cases à cocher, est gardé tel quel.
 */
export function normaliserAllergenes(noms: readonly string[]): string[] {
  const propres = noms.map((nom) => nom.trim()).filter(Boolean);
  return [...new Set(propres.map((nom) => PAR_CLE.get(cle(nom)) ?? nom))];
}

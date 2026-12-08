/**
 * Les montants sont toujours stockés en entiers, dans l'unité minimale de la devise
 * (centimes pour l'euro, francs pour le franc CFA qui n'a pas de décimales).
 * Aucun nombre à virgule n'est utilisé pour l'argent.
 */
export const DEVISES = {
  XOF: { decimales: 0, symbole: "FCFA", nom: "franc CFA (Afrique de l'Ouest)" },
  XAF: { decimales: 0, symbole: "FCFA", nom: "franc CFA (Afrique centrale)" },
  EUR: { decimales: 2, symbole: "€", nom: "euro" },
  MAD: { decimales: 2, symbole: "DH", nom: "dirham marocain" },
} as const;

export type Devise = keyof typeof DEVISES;

export function nomDevise(devise: Devise): string {
  return DEVISES[devise].nom;
}

export function estDevise(valeur: string): valeur is Devise {
  return Object.prototype.hasOwnProperty.call(DEVISES, valeur);
}

function verifierEntier(montant: number): void {
  if (!Number.isSafeInteger(montant)) {
    throw new RangeError(`Montant invalide : ${montant} n'est pas un entier.`);
  }
}

/** Affiche un montant : 1250 EUR → « 12,50 € » ; 5000 XOF → « 5 000 FCFA ». */
export function formaterMontant(montant: number, devise: Devise): string {
  verifierEntier(montant);
  const { decimales, symbole } = DEVISES[devise];
  const valeur = montant / 10 ** decimales;
  const texte = new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  }).format(valeur);
  // Intl utilise des espaces insécables fines : on les garde, et on ajoute le symbole.
  return `${texte}\u00a0${symbole}`;
}

/** Montant prêt à être ressaisi dans un champ : « 32 732 », « 49,90 » (sans symbole). */
export function montantPourSaisie(montant: number, devise: Devise): string {
  verifierEntier(montant);
  const { decimales } = DEVISES[devise];
  return new Intl.NumberFormat("fr-FR", {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  })
    .format(montant / 10 ** decimales)
    .replace(/\s/gu, " ");
}

/**
 * Convertit une saisie (« 12,5 », « 12.50 », « 5 000 ») en unités minimales.
 * Renvoie null si la saisie n'est pas un montant valide pour la devise.
 */
export function analyserMontant(saisie: string, devise: Devise): number | null {
  const { decimales } = DEVISES[devise];
  const nettoyee = saisie.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
  const motif = decimales === 0 ? /^-?\d+$/ : new RegExp(`^-?\\d+(\\.\\d{1,${decimales}})?$`);
  if (!motif.test(nettoyee)) return null;
  const negatif = nettoyee.startsWith("-");
  const [entiere = "0", fraction = ""] = nettoyee.replace("-", "").split(".");
  const resultat =
    Number(entiere) * 10 ** decimales + Number(fraction.padEnd(decimales, "0") || "0");
  if (!Number.isSafeInteger(resultat)) return null;
  return negatif ? -resultat : resultat;
}

/** Additionne des montants entiers en refusant toute valeur non entière. */
export function sommeMontants(montants: readonly number[]): number {
  let total = 0;
  for (const montant of montants) {
    verifierEntier(montant);
    total += montant;
  }
  verifierEntier(total);
  return total;
}

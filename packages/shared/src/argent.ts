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

/**
 * Montant toujours affiché avec deux chiffres après la virgule, même en franc CFA
 * (« 500,00 FCFA ») : écrans de personnalisation des produits.
 */
export function formaterMontantDeuxDecimales(montant: number, devise: Devise): string {
  return `${montantDeuxDecimales(montant, devise)}\u00a0${DEVISES[devise].symbole}`;
}

/** Même montant sans symbole, prêt à être ressaisi : « 500,00 ». */
export function montantDeuxDecimales(montant: number, devise: Devise): string {
  verifierEntier(montant);
  return new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    .format(montant / 10 ** DEVISES[devise].decimales)
    .replace(/\s/gu, " ");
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
 * Le franc CFA n'a pas de centimes : « 500,00 » est accepté, « 500,50 » ne l'est pas.
 * Renvoie null si la saisie n'est pas un montant valide pour la devise.
 */
export function analyserMontant(saisie: string, devise: Devise): number | null {
  const { decimales } = DEVISES[devise];
  const nettoyee = saisie.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
  const motif =
    decimales === 0 ? /^-?\d+(\.0{1,2})?$/ : new RegExp(`^-?\\d+(\\.\\d{1,${decimales}})?$`);
  if (!motif.test(nettoyee)) return null;
  const negatif = nettoyee.startsWith("-");
  const [entiere = "0", fraction = ""] = nettoyee.replace("-", "").split(".");
  const resultat =
    Number(entiere) * 10 ** decimales +
    (decimales === 0 ? 0 : Number(fraction.padEnd(decimales, "0") || "0"));
  if (!Number.isSafeInteger(resultat)) return null;
  return negatif ? -resultat : resultat;
}

/**
 * Complète un prix tapé à la main avec les centimes de la devise : en euro, « 1 » devient « 1,00 »
 * et « 1.1 » devient « 1,10 ». Le franc CFA, sans centimes, reste tel quel, sauf dans les écrans
 * à deux décimales. Une saisie vide ou incorrecte n'est pas modifiée : l'erreur reste visible.
 */
export function completerMontant(saisie: string, devise: Devise, deuxDecimales = false): string {
  if (DEVISES[devise].decimales === 0 && !deuxDecimales) return saisie;
  const montant = analyserMontant(
    saisie
      .trim()
      .replace(/^[.,](?=\d)/, "0,")
      .replace(/(\d)[.,]$/, "$1"),
    devise,
  );
  return montant === null ? saisie : montantDeuxDecimales(montant, devise);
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

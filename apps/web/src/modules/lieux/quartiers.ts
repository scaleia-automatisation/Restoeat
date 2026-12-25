import { formaterMontant, type Devise } from "@restoeat/shared";

/** Quartier livré par un restaurant, avec son prix de livraison (R17.21). */
export interface QuartierLivre {
  id: string;
  nom: string;
  prix: number;
}

export function trierQuartiers<T extends { nom: string }>(quartiers: readonly T[]): T[] {
  return [...quartiers].sort((a, b) =>
    a.nom.localeCompare(b.nom, "fr", { sensitivity: "base", numeric: true }),
  );
}

/** Sans accents, majuscules ni ponctuation : « medina » trouve « Médina », « point e » « Point-E ». */
export function texteComparable(texte: string): string {
  return texte
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function chercherQuartiers<T extends { nom: string }>(
  quartiers: readonly T[],
  recherche: string,
): T[] {
  const cherche = texteComparable(recherche);
  return quartiers.filter((quartier) => texteComparable(quartier.nom).includes(cherche));
}

export function libellePrixLivraison(prix: number, devise: Devise): string {
  return prix === 0 ? "Gratuit" : formaterMontant(prix, devise);
}

/** « 500 FCFA », ou « de 500 FCFA à 1 500 FCFA » quand les prix diffèrent. */
export function fourchettePrix(quartiers: readonly { prix: number }[], devise: Devise): string {
  const prix = quartiers.map((quartier) => quartier.prix);
  const minimum = Math.min(...prix);
  const maximum = Math.max(...prix);
  return minimum === maximum
    ? libellePrixLivraison(minimum, devise)
    : `de ${formaterMontant(minimum, devise)} à ${formaterMontant(maximum, devise)}`;
}

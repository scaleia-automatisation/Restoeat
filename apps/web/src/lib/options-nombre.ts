/**
 * Listes déroulantes de nombres. Une valeur déjà enregistrée qui n'est pas dans la liste (12 min,
 * 45 km…) y reste proposée, à sa place : ouvrir puis enregistrer un formulaire ne la change jamais.
 */
export interface OptionListe {
  valeur: string;
  libelle: string;
}

type Actuel = number | string | null | undefined;

const enNombre = (valeur: string) => Number(valeur.replace(",", "."));

export function optionsNombre(
  proposes: readonly number[],
  libelle: (nombre: number) => string,
  ...actuels: Actuel[]
): OptionListe[] {
  const nombres = new Set(proposes);
  for (const actuel of actuels) {
    const texte = String(actuel ?? "").trim();
    if (/^\d+([.,]\d+)?$/.test(texte)) nombres.add(enNombre(texte));
  }
  return [...nombres]
    .sort((a, b) => a - b)
    .map((nombre) => ({ valeur: String(nombre).replace(".", ","), libelle: libelle(nombre) }));
}

/** Nombres entiers de `debut` à `fin`, de `pas` en `pas`. */
export function suite(debut: number, fin: number, pas = 1): number[] {
  return Array.from({ length: Math.floor((fin - debut) / pas) + 1 }, (_, i) => debut + i * pas);
}

/** « 45 min », « 1 h », « 1 h 30 ». */
export function libelleMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const reste = minutes % 60;
  return `${Math.floor(minutes / 60)} h${reste ? ` ${String(reste).padStart(2, "0")}` : ""}`;
}

export const libelleJours = (jours: number) => `${jours} jour${jours > 1 ? "s" : ""}`;

/** Aucun temps à ce niveau : le niveau suivant s'applique (R14.1). */
export const OPTION_TEMPS_PAR_DEFAUT: OptionListe = { valeur: "", libelle: "Par défaut" };

/** Temps de préparation : de 5 à 30 minutes, par tranche de 5. */
export const optionsTemps = (...actuels: Actuel[]) =>
  optionsNombre(suite(5, 30, 5), (minutes) => `${minutes} min`, ...actuels);

/** Délai avant le retrait ou la livraison d'une commande en ligne. */
export const optionsDelai = (...actuels: Actuel[]) =>
  optionsNombre(
    [...suite(0, 30, 5), 45, 60, 90, 120],
    (minutes) => (minutes === 0 ? "Aucun" : libelleMinutes(minutes)),
    ...actuels,
  );

/** Seuils et durées d'un écran : de 5 minutes à 1 heure. */
export const optionsAttente = (...actuels: Actuel[]) =>
  optionsNombre(suite(5, 60, 5), libelleMinutes, ...actuels);

/** Nombre d'articles minimum requis dans une étape. */
export const optionsArticlesMin = (...actuels: Actuel[]) =>
  optionsNombre(suite(0, 20), String, ...actuels);

/** Nombre d'articles maximum dans une étape ; vide : sans limite. */
export const optionsArticlesMax = (...actuels: Actuel[]): OptionListe[] => [
  { valeur: "", libelle: "Sans limite" },
  ...optionsNombre(suite(1, 20), String, ...actuels),
];

/** Fuseau d'affichage par défaut de l'administration (Afrique de l'Ouest, UTC+0). */
export const FUSEAU_PAR_DEFAUT = "Africa/Dakar";

/** « 8 déc. 2026, 14:05 » dans le fuseau demandé. */
export function formaterDateHeure(iso: string, fuseau = FUSEAU_PAR_DEFAUT): string {
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: fuseau,
  }).format(new Date(iso));
}

/** « 14:05 » dans le fuseau demandé. */
export function formaterHeure(iso: string, fuseau = FUSEAU_PAR_DEFAUT): string {
  return new Intl.DateTimeFormat("fr-FR", { timeStyle: "short", timeZone: fuseau }).format(
    new Date(iso),
  );
}

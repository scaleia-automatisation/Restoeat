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

/** Décalage (en minutes) d'un fuseau par rapport à UTC à un instant donné. */
function decalageMinutes(instant: Date, fuseau: string): number {
  const morceaux = new Intl.DateTimeFormat("en-US", {
    timeZone: fuseau,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const valeur = (type: string) => Number(morceaux.find((m) => m.type === type)?.value);
  const commeUtc = Date.UTC(
    valeur("year"),
    valeur("month") - 1,
    valeur("day"),
    valeur("hour"),
    valeur("minute"),
    valeur("second"),
  );
  return Math.round((commeUtc - instant.getTime()) / 60_000);
}

/**
 * Convertit une date-heure saisie dans le fuseau du restaurant (« 2026-12-24T18:30 »)
 * en instant ISO (UTC). Renvoie null si la saisie est invalide.
 */
export function versInstant(saisieLocale: string, fuseau: string): string | null {
  const correspondance = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(saisieLocale.trim());
  if (!correspondance) return null;
  const [, annee, mois, jour, heure = "00", minute = "00"] = correspondance;
  const commeUtc = Date.UTC(
    Number(annee),
    Number(mois) - 1,
    Number(jour),
    Number(heure),
    Number(minute),
  );
  if (Number.isNaN(commeUtc)) return null;
  // Deux passes pour tomber juste autour des changements d'heure.
  let instant = commeUtc - decalageMinutes(new Date(commeUtc), fuseau) * 60_000;
  instant = commeUtc - decalageMinutes(new Date(instant), fuseau) * 60_000;
  return new Date(instant).toISOString();
}

/** Jour « AAAA-MM-JJ » d'un instant dans le fuseau demandé. */
export function jourLocal(fuseau: string, maintenant = Date.now()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: fuseau,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(maintenant);
}

/**
 * Les quarts d'heure (instants ISO) d'un jour « AAAA-MM-JJ », au plus tôt dans 15 minutes
 * et au plus tard dans `joursMax` jours.
 */
export function quartsDuJour(
  jour: string,
  fuseau: string,
  joursMax: number,
  maintenant = Date.now(),
): string[] {
  const bornes = bornesJournee(jour, "00:00", fuseau);
  if (!bornes) return [];
  const quart = 15 * 60_000;
  const limite = maintenant + joursMax * 86_400_000;
  const quarts: string[] = [];
  for (let t = Date.parse(bornes.debut); t < Date.parse(bornes.fin); t += quart) {
    if (t >= maintenant + quart && (joursMax === 0 || t <= limite)) {
      quarts.push(new Date(t).toISOString());
    }
  }
  return quarts;
}

/** « Aujourd'hui », « Demain » ou « sam. 26 déc. ». */
export function libelleJour(jour: string, aujourdhui: string): string {
  if (jour === aujourdhui) return "Aujourd'hui";
  if (jour === decalerJour(aujourdhui, 1)) return "Demain";
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${jour}T00:00:00Z`));
}

/** Durée restante lisible : « 45 min », « 2 h 10 », « 3 j ». */
export function dureeRestante(finIso: string, maintenant = Date.now()): string {
  const minutes = Math.max(0, Math.round((new Date(finIso).getTime() - maintenant) / 60_000));
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 48 * 60) {
    const heures = Math.floor(minutes / 60);
    const reste = minutes % 60;
    return reste === 0 ? `${heures} h` : `${heures} h ${String(reste).padStart(2, "0")}`;
  }
  return `${Math.round(minutes / 1440)} j`;
}

/** Bornes (instants ISO) d'une journée de service « AAAA-MM-JJ » qui commence à « HH:MM ». */
export function bornesJournee(
  jour: string,
  heureDebut: string,
  fuseau: string,
): { debut: string; fin: string } | null {
  const debut = versInstant(`${jour}T${heureDebut.slice(0, 5)}`, fuseau);
  if (!debut) return null;
  const suivant = new Date(`${jour}T00:00:00Z`);
  suivant.setUTCDate(suivant.getUTCDate() + 1);
  const fin = versInstant(
    `${suivant.toISOString().slice(0, 10)}T${heureDebut.slice(0, 5)}`,
    fuseau,
  );
  return fin ? { debut, fin } : null;
}

/** Ajoute des jours à une date « AAAA-MM-JJ ». */
export function decalerJour(jour: string, jours: number): string {
  const date = new Date(`${jour}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + jours);
  return date.toISOString().slice(0, 10);
}

/** Journée de service « AAAA-MM-JJ » à laquelle appartient un instant (même règle que la base). */
export function journeeDeService(iso: string, heureDebut: string, fuseau: string): string {
  const jour = jourLocal(fuseau, Date.parse(iso));
  const bornes = bornesJournee(jour, heureDebut, fuseau);
  return bornes && Date.parse(iso) < Date.parse(bornes.debut) ? decalerJour(jour, -1) : jour;
}

import { decalerJour } from "@/lib/dates";

export type VueHistorique = "jour" | "semaine" | "mois" | "dates";

/** Durée maximale d'une période, en jours (limite aussi vérifiée en base). */
export const JOURS_MAX = 400;

export interface PeriodeHistorique {
  vue: VueHistorique;
  /** Journées de service, incluses. */
  debut: string;
  fin: string;
  libelle: string;
  /** Paramètres d'adresse de la période d'avant et d'après ; null quand il n'y en a pas. */
  precedente: string | null;
  suivante: string | null;
  /** La période demandée dépassait la durée maximale. */
  raccourcie: boolean;
}

const valide = (jour: string | undefined): jour is string => {
  if (!jour || !/^\d{4}-\d{2}-\d{2}$/.test(jour)) return false;
  const date = new Date(`${jour}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === jour;
};

const ecrire = (jour: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("fr-FR", { ...options, timeZone: "UTC" }).format(
    new Date(`${jour}T00:00:00Z`),
  );

/** « mercredi 23 décembre 2026 ». */
export function jourEnLettres(jour: string): string {
  return ecrire(jour, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

const jourCourt = (jour: string) =>
  ecrire(jour, { day: "numeric", month: "long", year: "numeric" });

/** « Aujourd'hui », « Hier », « Avant-hier », sinon null. */
export function jourProche(jour: string, aujourdhui: string): string | null {
  if (jour === aujourdhui) return "Aujourd'hui";
  if (jour === decalerJour(aujourdhui, -1)) return "Hier";
  if (jour === decalerJour(aujourdhui, -2)) return "Avant-hier";
  return null;
}

/** « 12h–14h ». */
export function libelleTranche(heure: number): string {
  return `${heure}h–${(heure + 2) % 24}h`;
}

/**
 * Période à afficher d'après l'adresse, à partir de la journée de service en cours.
 * Une date absente, invalide ou à venir revient à aujourd'hui.
 */
export function periodeHistorique(
  demande: { vue?: string; jour?: string; du?: string; au?: string },
  aujourdhui: string,
): PeriodeHistorique {
  const passe = (jour: string) => (jour > aujourdhui ? aujourdhui : jour);
  const jour = valide(demande.jour) ? passe(demande.jour) : aujourdhui;

  if (demande.vue === "semaine") {
    // Semaine du lundi au dimanche.
    const rang = (new Date(`${jour}T00:00:00Z`).getUTCDay() + 6) % 7;
    const debut = decalerJour(jour, -rang);
    const dimanche = decalerJour(debut, 6);
    return {
      vue: "semaine",
      debut,
      fin: passe(dimanche),
      libelle: `Semaine du ${jourCourt(debut)}`,
      precedente: `vue=semaine&jour=${decalerJour(debut, -7)}`,
      suivante: dimanche < aujourdhui ? `vue=semaine&jour=${decalerJour(debut, 7)}` : null,
      raccourcie: false,
    };
  }

  if (demande.vue === "mois") {
    const debut = `${jour.slice(0, 8)}01`;
    const moisSuivant = `${decalerJour(debut, 31).slice(0, 8)}01`;
    return {
      vue: "mois",
      debut,
      fin: passe(decalerJour(moisSuivant, -1)),
      libelle: ecrire(debut, { month: "long", year: "numeric" }),
      precedente: `vue=mois&jour=${decalerJour(debut, -1)}`,
      suivante: moisSuivant <= aujourdhui ? `vue=mois&jour=${moisSuivant}` : null,
      raccourcie: false,
    };
  }

  if (demande.vue === "dates" && (valide(demande.du) || valide(demande.au))) {
    const du = passe(valide(demande.du) ? demande.du : demande.au!);
    const au = passe(valide(demande.au) ? demande.au : demande.du!);
    const fin = du > au ? du : au;
    const minimum = decalerJour(fin, -JOURS_MAX);
    const voulu = du > au ? au : du;
    const debut = voulu < minimum ? minimum : voulu;
    return {
      vue: "dates",
      debut,
      fin,
      libelle: `Du ${jourCourt(debut)} au ${jourCourt(fin)}`,
      precedente: null,
      suivante: null,
      raccourcie: voulu < minimum,
    };
  }

  const proche = jourProche(jour, aujourdhui);
  return {
    vue: "jour",
    debut: jour,
    fin: jour,
    libelle: proche ? `${proche}, ${jourEnLettres(jour)}` : jourEnLettres(jour),
    precedente: `jour=${decalerJour(jour, -1)}`,
    suivante: jour < aujourdhui ? `jour=${decalerJour(jour, 1)}` : null,
    raccourcie: false,
  };
}

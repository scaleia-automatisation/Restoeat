import { decalerJour } from "@/lib/dates";

export const PERIODES = {
  aujourdhui: "Aujourd'hui",
  hier: "Hier",
  semaine: "Cette semaine",
  mois: "Ce mois",
  personnalisee: "Période personnalisée",
} as const;

export type Periode = keyof typeof PERIODES;

const JOUR = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Bornes (journées de service, incluses) d'une période (R19.1), à partir de la journée
 * de service en cours. Une période personnalisée invalide revient à « aujourd'hui ».
 */
export function bornesPeriode(
  periode: string | undefined,
  aujourdhui: string,
  du?: string,
  au?: string,
): { periode: Periode; debut: string; fin: string } {
  switch (periode) {
    case "hier": {
      const hier = decalerJour(aujourdhui, -1);
      return { periode, debut: hier, fin: hier };
    }
    case "semaine": {
      // Semaine du lundi au dimanche.
      const jourSemaine = (new Date(`${aujourdhui}T00:00:00Z`).getUTCDay() + 6) % 7;
      return { periode, debut: decalerJour(aujourdhui, -jourSemaine), fin: aujourdhui };
    }
    case "mois":
      return { periode, debut: `${aujourdhui.slice(0, 8)}01`, fin: aujourdhui };
    case "personnalisee":
      if (du && au && JOUR.test(du) && JOUR.test(au) && du <= au && decalerJour(du, 400) >= au) {
        return { periode, debut: du, fin: au };
      }
      return { periode: "aujourdhui", debut: aujourdhui, fin: aujourdhui };
    default:
      return { periode: "aujourdhui", debut: aujourdhui, fin: aujourdhui };
  }
}

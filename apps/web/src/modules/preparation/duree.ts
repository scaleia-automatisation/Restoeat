import { libelleEcoule, minutesEcoulees } from "./flux";

/** Au-delà, une commande pas encore remise est en retard au comptoir (R11.24). */
export const MINUTES_RETARD_COMPTOIR = 20;

/** Temps écoulé et retard au comptoir. */
export function dureeComptoir(depuis: string, maintenant: number) {
  return {
    libelle: libelleEcoule(depuis, maintenant),
    enRetard: minutesEcoulees(depuis, maintenant) > MINUTES_RETARD_COMPTOIR,
  };
}

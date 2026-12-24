import { minutesEcoulees } from "./flux";

/** Au-delà, une commande pas encore remise est en retard au comptoir (R11.24). */
export const MINUTES_RETARD_COMPTOIR = 20;

/** Temps écoulé, au plus court : « 12 min », « 4h31 », et le retard au comptoir. */
export function dureeComptoir(depuis: string, maintenant: number) {
  const minutes = minutesEcoulees(depuis, maintenant);
  return {
    libelle:
      minutes < 60
        ? `${minutes} min`
        : `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}`,
    enRetard: minutes > MINUTES_RETARD_COMPTOIR,
  };
}

import "server-only";
import { texteChiffreDuJour } from "@restoeat/shared";
import { restaurantParId } from "@/modules/restaurants/requetes";
import { caisseGlobale } from "./requetes";

/** Texte du chiffre du jour (caisse globale, ou une caisse), avec ses données. */
export async function texteDuJour(
  restaurantId: string,
  jour: string | null,
  caisse: string | null,
) {
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return null;
  const globale = await caisseGlobale(restaurantId, jour);
  if (!globale) return null;
  const texte = texteChiffreDuJour({
    restaurant: restaurant.nom,
    jour: globale.jour,
    devise: restaurant.devise,
    total: globale.total,
    commandes: globale.commandes,
    impayees: globale.impayees,
    moyens: globale.moyens,
    sessions: globale.sessions.map((s) => ({
      caisse: s.caisse,
      employe: s.employe,
      total: s.total,
      ecart: s.ecart,
      fermee: s.fermee_le !== null,
    })),
    ...(caisse ? { caisse } : {}),
  });
  return { restaurant, globale, texte };
}

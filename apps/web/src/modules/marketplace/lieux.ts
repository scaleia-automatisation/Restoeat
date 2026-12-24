import { paysParCode } from "@restoeat/shared";

export interface Compte {
  valeur: string;
  libelle: string;
  restaurants: number;
}

export interface PaysPresent extends Compte {
  villes: Compte[];
}

const parLibelle = (a: Compte, b: Compte) => a.libelle.localeCompare(b.libelle, "fr");

export function nomPays(code: string): string {
  return paysParCode(code)?.nom ?? code;
}

/** Pays présents sur la marketplace, chacun avec ses villes et leurs nombres de restaurants. */
export function paysPresents(
  lieux: readonly { pays: string; ville: string | null; restaurants: number }[],
): PaysPresent[] {
  const pays = new Map<string, PaysPresent>();
  for (const lieu of lieux) {
    const entree = pays.get(lieu.pays) ?? {
      valeur: lieu.pays,
      libelle: nomPays(lieu.pays),
      restaurants: 0,
      villes: [],
    };
    entree.restaurants += lieu.restaurants;
    if (lieu.ville) {
      entree.villes.push({
        valeur: lieu.ville,
        libelle: lieu.ville,
        restaurants: lieu.restaurants,
      });
    }
    pays.set(lieu.pays, entree);
  }
  return [...pays.values()]
    .map((entree) => ({ ...entree, villes: entree.villes.sort(parLibelle) }))
    .sort(parLibelle);
}

/** Distance affichée sur une carte ; depuis le centre de la ville du restaurant, elle est approchée. */
export function libelleDistance(distanceKm: number | null, exacte: boolean): string {
  if (distanceKm === null) return "";
  // Au-delà de 10 km, les centaines de mètres n'apportent rien.
  const arrondie = distanceKm < 10 ? distanceKm : Math.round(distanceKm);
  if (exacte) return `${arrondie.toLocaleString("fr-FR")} km`;
  // Même ville que le point de départ : la distance réelle n'est pas connue.
  if (distanceKm < 1) return "";
  return `environ ${Math.round(distanceKm).toLocaleString("fr-FR")} km`;
}

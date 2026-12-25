import "server-only";
import { cache } from "react";
import {
  distanceKm,
  ECART_MAX_VILLE_KM,
  PAYS_PARAMETRES,
  paysParCode,
  type Position,
} from "@restoeat/shared";
import { creerClientServeur } from "@/lib/supabase/serveur";

/** Villes proposées dans les listes (table publique public.villes), avec leur centre. */
export interface Ville extends Position {
  code: string;
  pays: string;
  nom: string;
}

export const listeVilles = cache(async (): Promise<Ville[]> => {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("villes")
    .select("code, pays, nom, latitude, longitude")
    .eq("actif", true);
  return (data ?? [])
    .map((ville) => ({
      ...ville,
      latitude: Number(ville.latitude),
      longitude: Number(ville.longitude),
    }))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
});

/** Noms des villes de chaque pays, par ordre alphabétique (listes déroulantes). */
export async function villesParPays(): Promise<Record<string, string[]>> {
  const resultat: Record<string, string[]> = {};
  for (const ville of await listeVilles()) (resultat[ville.pays] ??= []).push(ville.nom);
  return resultat;
}

/** Villes groupées par pays pour une liste déroulante ; les pays de `enTete` viennent d'abord. */
export async function groupesVilles(
  enTete: readonly string[] = [],
): Promise<{ pays: string; villes: { code: string; nom: string }[] }[]> {
  const villes = await listeVilles();
  const codes = [...new Set([...enTete, ...PAYS_PARAMETRES.map((pays) => pays.code)])];
  return codes
    .map((code) => ({
      pays: paysParCode(code)?.nom ?? code,
      villes: villes
        .filter((ville) => ville.pays === code)
        .map((ville) => ({ code: ville.code, nom: ville.nom })),
    }))
    .filter((groupe) => groupe.villes.length > 0);
}

/**
 * Vérifie le lieu saisi pour un restaurant : ville de la liste du pays (ou ville déjà enregistrée,
 * même hors liste) et position exacte cohérente avec cette ville. Renvoie les erreurs par champ.
 */
export async function erreursLieu(
  saisie: { pays: string; ville: string | null } & {
    latitude?: number | null;
    longitude?: number | null;
  },
  actuel?: { pays: string; ville: string | null },
): Promise<Record<string, string>> {
  if (!saisie.ville) return {};
  const ville = (await listeVilles()).find((v) => v.pays === saisie.pays && v.nom === saisie.ville);
  if (!ville) {
    const inchangee = actuel?.pays === saisie.pays && actuel.ville === saisie.ville;
    return inchangee ? {} : { ville: "Choisissez une ville de la liste." };
  }
  if (saisie.latitude == null || saisie.longitude == null) return {};
  const ecart = distanceKm(ville, { latitude: saisie.latitude, longitude: saisie.longitude });
  if (ecart <= ECART_MAX_VILLE_KM) return {};
  return {
    latitude: `Cette position est à ${Math.round(ecart).toLocaleString("fr-FR")} km de ${ville.nom} : corrigez-la ou effacez-la.`,
  };
}

export interface QuartierReglage {
  id: string;
  nom: string;
  /** Prix de livraison ; `null` : quartier non livré. */
  prix: number | null;
}

/** Quartiers de la ville du restaurant, livrés ou non (R17.21). */
export async function quartiersRestaurant(restaurantId: string): Promise<QuartierReglage[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase.rpc("quartiers_restaurant", { restaurant: restaurantId });
  return ((data ?? []) as QuartierReglage[]).map(({ id, nom, prix }) => ({ id, nom, prix }));
}

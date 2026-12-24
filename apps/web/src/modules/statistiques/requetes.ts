import "server-only";
import { creerClientServeur } from "@/lib/supabase/serveur";

export interface Statistiques {
  avancees: boolean;
  chiffre_affaires: number;
  commandes: number;
  panier_moyen: number;
  meilleurs_produits: { nom: string; quantite: number; montant: number }[];
  modes: { mode: string; commandes: number; montant: number }[];
  origines: { origine: string; commandes: number; montant: number }[];
  moins_vendus?: { nom: string; quantite: number; montant: number }[];
  annulees?: { commandes: number; montant: number };
  paiements_partiels?: number;
  reste_a_encaisser?: number;
  temps_preparation_minutes?: number | null;
  moyens_paiement?: { moyen: string; montant: number; operations: number }[];
  par_jour?: { jour: string; commandes: number; chiffre_affaires: number }[];
}

/** Journée de service en cours (selon le fuseau et l'heure de début de journée). */
export async function journeeEnCours(restaurantId: string): Promise<string> {
  const supabase = await creerClientServeur();
  const { data } = await supabase.rpc("jour_service", { restaurant: restaurantId });
  return (data as string | null) ?? new Date().toISOString().slice(0, 10);
}

export async function statistiquesRestaurant(
  restaurantId: string,
  debut: string,
  fin: string,
): Promise<Statistiques | null> {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("statistiques_restaurant", {
    restaurant: restaurantId,
    debut,
    fin,
  });
  if (error) return null;
  const stats = data as Statistiques;
  // « À emporter » en caisse et en ligne : une seule ligne (R8.2).
  const modes = new Map<string, Statistiques["modes"][number]>();
  for (const ligne of stats.modes) {
    const mode = ligne.mode === "click_collect" ? "emporter" : ligne.mode;
    const deja = modes.get(mode);
    modes.set(mode, {
      mode,
      commandes: ligne.commandes + (deja?.commandes ?? 0),
      montant: ligne.montant + (deja?.montant ?? 0),
    });
  }
  return { ...stats, modes: [...modes.values()].sort((a, b) => b.montant - a.montant) };
}

export interface StatistiquesGlobales {
  nouveaux_restaurants: number;
  restaurants_actifs: number;
  par_devise: { devise: string; commandes: number; chiffre_affaires: number }[];
  origines: { origine: string; commandes: number }[];
  meilleurs_restaurants: {
    nom: string;
    slug: string;
    devise: string;
    commandes: number;
    chiffre_affaires: number;
  }[];
}

export async function statistiquesGlobales(
  debut: string,
  fin: string,
): Promise<StatistiquesGlobales | null> {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("admin_statistiques_periode", { debut, fin });
  if (error) return null;
  return data as StatistiquesGlobales;
}

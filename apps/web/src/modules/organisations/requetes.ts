import "server-only";
import { creerClientServeur } from "@/lib/supabase/serveur";

export interface ProduitCommun {
  id: string;
  nom: string;
  description: string | null;
  prix: number;
  categorie: string | null;
  actif: boolean;
  deploiements: {
    restaurant_id: string;
    produit_id: string;
    prix: number;
    prix_specifique: boolean;
    actif: boolean;
  }[];
}

export interface Organisation {
  id: string;
  nom: string;
  premium: boolean;
  surcharges_locales_autorisees: boolean;
  restaurants: { id: string; nom: string; slug: string; devise: string; statut: string }[];
  rattachables: { id: string; nom: string; slug: string }[];
  produits: ProduitCommun[];
}

/** Organisation du restaurant, si l'utilisateur en est responsable (R18). */
export async function monOrganisation(restaurantId: string): Promise<Organisation | null> {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("mon_organisation", { restaurant: restaurantId });
  if (error || !data) return null;
  return data as Organisation;
}

export interface LigneComparaison {
  restaurant: string;
  slug: string;
  devise: string;
  commandes: number;
  chiffre_affaires: number;
  panier_moyen: number;
  annulees: number;
}

export async function comparaisonOrganisation(
  organisationId: string,
  debut: string,
  fin: string,
): Promise<LigneComparaison[]> {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("comparaison_organisation", {
    organisation: organisationId,
    debut,
    fin,
  });
  if (error) return [];
  return (data ?? []) as LigneComparaison[];
}

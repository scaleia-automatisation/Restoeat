import "server-only";
import { cache } from "react";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { lireEnvPublic } from "@/lib/env";

export interface Categorie {
  id: string;
  nom: string;
  description: string | null;
  position: number;
  actif: boolean;
  tempsPreparation: number | null;
}

export interface Produit {
  id: string;
  categorieId: string | null;
  nom: string;
  description: string | null;
  prix: number;
  tvaSurPlace: number;
  tvaEmporter: number;
  imageChemin: string | null;
  tempsPreparation: number | null;
  visibleMarketplace: boolean;
  actif: boolean;
  imprimeEtiquette: boolean;
  allergenes: string[];
  position: number;
}

export const categoriesRestaurant = cache(async (restaurantId: string): Promise<Categorie[]> => {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("categories")
    .select("id, nom, description, position, actif, temps_preparation_minutes")
    .eq("restaurant_id", restaurantId)
    .order("position")
    .order("nom");
  if (error) throw new Error("Lecture des catégories impossible");
  return (data ?? []).map((ligne) => ({
    id: ligne.id,
    nom: ligne.nom,
    description: ligne.description,
    position: ligne.position,
    actif: ligne.actif,
    tempsPreparation: ligne.temps_preparation_minutes,
  }));
});

const COLONNES_PRODUIT =
  "id, categorie_id, nom, description, prix, tva_sur_place_pdm, tva_emporter_pdm, image_chemin, temps_preparation_minutes, visible_marketplace, actif, imprime_etiquette, allergenes, position";

interface LigneProduit {
  id: string;
  categorie_id: string | null;
  nom: string;
  description: string | null;
  prix: number;
  tva_sur_place_pdm: number;
  tva_emporter_pdm: number;
  image_chemin: string | null;
  temps_preparation_minutes: number | null;
  visible_marketplace: boolean;
  actif: boolean;
  imprime_etiquette: boolean;
  allergenes: string[];
  position: number;
}

function versProduit(ligne: LigneProduit): Produit {
  return {
    id: ligne.id,
    categorieId: ligne.categorie_id,
    nom: ligne.nom,
    description: ligne.description,
    prix: ligne.prix,
    tvaSurPlace: ligne.tva_sur_place_pdm,
    tvaEmporter: ligne.tva_emporter_pdm,
    imageChemin: ligne.image_chemin,
    tempsPreparation: ligne.temps_preparation_minutes,
    visibleMarketplace: ligne.visible_marketplace,
    actif: ligne.actif,
    imprimeEtiquette: ligne.imprime_etiquette,
    allergenes: ligne.allergenes,
    position: ligne.position,
  };
}

/** Produits non archivés du restaurant, dans l'ordre d'affichage. */
export const produitsRestaurant = cache(async (restaurantId: string): Promise<Produit[]> => {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("produits")
    .select(COLONNES_PRODUIT)
    .eq("restaurant_id", restaurantId)
    .is("archive_le", null)
    .order("position")
    .order("nom");
  if (error) throw new Error("Lecture des produits impossible");
  return ((data ?? []) as LigneProduit[]).map(versProduit);
});

export async function produitParId(restaurantId: string, id: string): Promise<Produit | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("produits")
    .select(COLONNES_PRODUIT)
    .eq("restaurant_id", restaurantId)
    .eq("id", id)
    .is("archive_le", null)
    .maybeSingle();
  return data ? versProduit(data as LigneProduit) : null;
}

/** Adresse publique d'une image du bucket « images ». */
export function urlImage(chemin: string | null): string | null {
  if (!chemin) return null;
  return `${lireEnvPublic().NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/images/${chemin}`;
}

import "server-only";
import { cache } from "react";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { lireEnvPublic } from "@/lib/env";

export interface Categorie {
  id: string;
  nom: string;
  description: string | null;
  imageChemin: string | null;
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
    .select("id, nom, description, image_chemin, position, actif, temps_preparation_minutes")
    .eq("restaurant_id", restaurantId)
    .order("position")
    .order("nom");
  if (error) throw new Error("Lecture des catégories impossible");
  return (data ?? []).map((ligne) => ({
    id: ligne.id,
    nom: ligne.nom,
    description: ligne.description,
    imageChemin: ligne.image_chemin,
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

export interface ChoixEtape {
  id: string;
  nom: string;
  prixSupplement: number;
  quantiteMax: number;
  produitLieId: string | null;
  actif: boolean;
}

export interface EtapeProduit {
  id: string;
  type: "supplements" | "composition";
  titre: string;
  description: string | null;
  obligatoire: boolean;
  choixMin: number;
  choixMax: number | null;
  position: number;
  choix: ChoixEtape[];
}

export interface CompositionProduit {
  etapes: EtapeProduit[];
  variantes: { id: string; nom: string; prix: number; actif: boolean }[];
  ingredients: { id: string; nom: string }[];
}

/** Étapes (avec leurs choix), variantes et ingrédients d'un produit. */
export async function compositionProduit(produitId: string): Promise<CompositionProduit> {
  const supabase = await creerClientServeur();
  const [{ data: etapes }, { data: variantes }, { data: ingredients }] = await Promise.all([
    supabase
      .from("etapes_composition")
      .select(
        "id, type, titre, description, obligatoire, choix_min, choix_max, position, choix_composition(id, nom, prix_supplement, quantite_max, produit_lie_id, actif, position, cree_le)",
      )
      .eq("produit_id", produitId)
      .order("position"),
    supabase
      .from("variantes_produits")
      .select("id, nom, prix, actif")
      .eq("produit_id", produitId)
      .order("position")
      .order("cree_le"),
    supabase
      .from("ingredients_produits")
      .select("ingredients(id, nom)")
      .eq("produit_id", produitId),
  ]);
  return {
    etapes: (etapes ?? []).map((etape) => ({
      id: etape.id,
      type: etape.type,
      titre: etape.titre,
      description: etape.description,
      obligatoire: etape.obligatoire,
      choixMin: etape.choix_min,
      choixMax: etape.choix_max,
      position: etape.position,
      choix: (
        etape.choix_composition as {
          id: string;
          nom: string;
          prix_supplement: number;
          quantite_max: number;
          produit_lie_id: string | null;
          actif: boolean;
          position: number;
          cree_le: string;
        }[]
      )
        .sort((a, b) => a.position - b.position || a.cree_le.localeCompare(b.cree_le))
        .map((choix) => ({
          id: choix.id,
          nom: choix.nom,
          prixSupplement: choix.prix_supplement,
          quantiteMax: choix.quantite_max,
          produitLieId: choix.produit_lie_id,
          actif: choix.actif,
        })),
    })),
    variantes: (variantes ?? []).map((variante) => ({
      id: variante.id,
      nom: variante.nom,
      prix: variante.prix,
      actif: variante.actif,
    })),
    ingredients: (ingredients ?? [])
      .map((ligne) => ligne.ingredients as unknown as { id: string; nom: string } | null)
      .filter((ingredient): ingredient is { id: string; nom: string } => ingredient !== null),
  };
}

export async function modelesConfiguration(
  restaurantId: string,
): Promise<{ id: string; nom: string; nombreEtapes: number }[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("configurations_produits")
    .select("id, nom, contenu")
    .eq("restaurant_id", restaurantId)
    .order("nom");
  return (data ?? []).map((modele) => ({
    id: modele.id,
    nom: modele.nom,
    nombreEtapes: Array.isArray(modele.contenu) ? modele.contenu.length : 0,
  }));
}

import "server-only";
import { cache } from "react";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { lireEnvPublic } from "@/lib/env";
import type { ContenuConfiguration } from "./resume-modele";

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
  composition: string | null;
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
  "id, categorie_id, nom, description, composition, prix, tva_sur_place_pdm, tva_emporter_pdm, image_chemin, temps_preparation_minutes, visible_marketplace, actif, imprime_etiquette, allergenes, position";

interface LigneProduit {
  id: string;
  categorie_id: string | null;
  nom: string;
  description: string | null;
  composition: string | null;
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
    composition: ligne.composition,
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

export interface ProduitArchive extends Produit {
  archiveLe: string;
}

/** Produits archivés du restaurant, le dernier archivé en premier. */
export async function produitsArchives(restaurantId: string): Promise<ProduitArchive[]> {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("produits")
    .select(`${COLONNES_PRODUIT}, archive_le`)
    .eq("restaurant_id", restaurantId)
    .not("archive_le", "is", null)
    .order("archive_le", { ascending: false });
  if (error) throw new Error("Lecture des produits archivés impossible");
  return ((data ?? []) as (LigneProduit & { archive_le: string })[]).map((ligne) => ({
    ...versProduit(ligne),
    archiveLe: ligne.archive_le,
  }));
}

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

/** Article réutilisable (« pain noir », « poulet »), avec sa photo. */
export interface Article {
  id: string;
  nom: string;
  image: string | null;
}

export interface GroupeArticles {
  id: string;
  nom: string;
  articles: string[];
}

export interface ArticleArchive extends Article {
  archiveLe: string;
}

/** Articles archivés du restaurant, le dernier archivé en premier. */
export async function articlesArchives(restaurantId: string): Promise<ArticleArchive[]> {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("ingredients")
    .select("id, nom, image_chemin, archive_le")
    .eq("restaurant_id", restaurantId)
    .not("archive_le", "is", null)
    .order("archive_le", { ascending: false });
  if (error) throw new Error("Lecture des articles archivés impossible");
  return (data ?? []).map((article) => ({
    id: article.id,
    nom: article.nom,
    image: urlImage(article.image_chemin),
    archiveLe: article.archive_le,
  }));
}

/** Articles et groupes du restaurant, pour configurer les étapes des produits (R5.10). */
export async function bibliothequeArticles(
  restaurantId: string,
): Promise<{ articles: Article[]; groupes: GroupeArticles[] }> {
  const supabase = await creerClientServeur();
  const [{ data: articles }, { data: groupes }] = await Promise.all([
    supabase
      .from("ingredients")
      .select("id, nom, image_chemin")
      .eq("restaurant_id", restaurantId)
      .is("archive_le", null)
      .order("nom"),
    supabase
      .from("groupes_articles")
      .select("id, nom, articles_groupes(ingredient_id, cree_le)")
      .eq("restaurant_id", restaurantId)
      .order("nom"),
  ]);
  const enService = new Set((articles ?? []).map((article) => article.id));
  return {
    articles: (articles ?? []).map((article) => ({
      id: article.id,
      nom: article.nom,
      image: urlImage(article.image_chemin),
    })),
    groupes: (groupes ?? []).map((groupe) => ({
      id: groupe.id,
      nom: groupe.nom,
      articles: (groupe.articles_groupes as { ingredient_id: string; cree_le: string }[])
        .sort((a, b) => a.cree_le.localeCompare(b.cree_le))
        .map((lien) => lien.ingredient_id)
        .filter((id) => enService.has(id)),
    })),
  };
}

/** Produit et ses étapes, pour y envoyer un groupe ou des articles. */
export interface ProduitEtapes {
  id: string;
  nom: string;
  etapes: { valeur: string; libelle: string }[];
}

export async function produitsAvecEtapes(restaurantId: string): Promise<ProduitEtapes[]> {
  const supabase = await creerClientServeur();
  const [produits, { data: etapes }] = await Promise.all([
    produitsRestaurant(restaurantId),
    supabase
      .from("etapes_composition")
      .select("id, produit_id, titre, position")
      .eq("restaurant_id", restaurantId)
      .order("position"),
  ]);
  return produits
    .map((produit) => ({
      id: produit.id,
      nom: produit.nom,
      etapes: (etapes ?? [])
        .filter((etape) => etape.produit_id === produit.id)
        .map((etape, rang) => ({
          valeur: etape.id as string,
          libelle: `Étape ${rang + 1} : ${etape.titre}`,
        })),
    }))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

export interface ProduitVariantes {
  id: string;
  nom: string;
  prix: number;
  variantes: { id: string; nom: string; prix: number }[];
}

/** Tous les produits, avec leurs variantes (onglet « Variantes » du catalogue). */
export async function produitsAvecVariantes(restaurantId: string): Promise<ProduitVariantes[]> {
  const supabase = await creerClientServeur();
  const [produits, { data: variantes }] = await Promise.all([
    produitsRestaurant(restaurantId),
    supabase
      .from("variantes_produits")
      .select("id, produit_id, nom, prix")
      .eq("restaurant_id", restaurantId)
      .order("position"),
  ]);
  return produits
    .map(({ id, nom, prix }) => ({
      id,
      nom,
      prix,
      variantes: (variantes ?? [])
        .filter((variante) => variante.produit_id === id)
        .map((variante) => ({ id: variante.id, nom: variante.nom, prix: variante.prix })),
    }))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

export interface ChoixEtape {
  id: string;
  nom: string;
  image: string | null;
  groupe: string | null;
  groupeId: string | null;
  /** Article de la bibliothèque ; null pour un produit du menu, ou en formule Essentiel. */
  articleId: string | null;
  prixSupplement: number;
  quantiteMax: number;
  quantiteIncluse: number;
  prixQuantiteSup: number | null;
  seuilSupplement: number | null;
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
        "id, type, titre, description, obligatoire, choix_min, choix_max, position, choix_composition(id, nom, prix_supplement, quantite_max, quantite_incluse, prix_quantite_sup, seuil_supplement, produit_lie_id, ingredient_id, actif, retire_par_archive, position, cree_le, ingredients(image_chemin), groupes_articles(id, nom))",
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
      .select("ingredients(id, nom, archive_le)")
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
        etape.choix_composition as unknown as {
          id: string;
          nom: string;
          prix_supplement: number;
          quantite_max: number;
          quantite_incluse: number;
          prix_quantite_sup: number | null;
          seuil_supplement: number | null;
          ingredients: { image_chemin: string | null } | null;
          groupes_articles: { id: string; nom: string } | null;
          produit_lie_id: string | null;
          ingredient_id: string | null;
          actif: boolean;
          retire_par_archive: boolean;
          position: number;
          cree_le: string;
        }[]
      )
        // Un article archivé garde sa place et ses prix, mais ne s'affiche pas (R5.23).
        .filter((choix) => !choix.retire_par_archive)
        .sort((a, b) => a.position - b.position || a.cree_le.localeCompare(b.cree_le))
        .map((choix) => ({
          id: choix.id,
          nom: choix.nom,
          prixSupplement: choix.prix_supplement,
          quantiteMax: choix.quantite_max,
          quantiteIncluse: choix.quantite_incluse,
          prixQuantiteSup: choix.prix_quantite_sup,
          seuilSupplement: choix.seuil_supplement,
          image: urlImage(choix.ingredients?.image_chemin ?? null),
          groupe: choix.groupes_articles?.nom ?? null,
          groupeId: choix.groupes_articles?.id ?? null,
          articleId: choix.ingredient_id,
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
      .map(
        (ligne) =>
          ligne.ingredients as unknown as {
            id: string;
            nom: string;
            archive_le: string | null;
          } | null,
      )
      .filter((ingredient) => ingredient !== null && ingredient.archive_le === null)
      .map((ingredient) => ({ id: ingredient!.id, nom: ingredient!.nom })),
  };
}

export interface ModeleProduit {
  id: string;
  nom: string;
  majLe: string;
  /** Produit d'où vient le modèle ; null pour un ancien modèle. */
  origine: { id: string; nom: string } | null;
  /** Titres des étapes, dans l'ordre. */
  etapes: string[];
  contenu: ContenuConfiguration;
}

/** Modèles de produit du restaurant, le dernier enregistré en premier (R5.21). */
export async function modelesProduit(restaurantId: string): Promise<ModeleProduit[]> {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("configurations_produits")
    .select("id, nom, contenu, reglages, maj_le, produits(id, nom)")
    .eq("restaurant_id", restaurantId)
    .order("maj_le", { ascending: false });
  if (error) throw new Error("Lecture des modèles impossible");
  return (data ?? []).map((modele) => {
    const etapes = (modele.contenu as { titre: string }[]).map(({ titre }) => titre);
    const reglages = modele.reglages as Partial<Record<string, unknown[]>> | null;
    const nombre = (cle: string) => reglages?.[cle]?.length ?? 0;
    return {
      id: modele.id,
      nom: modele.nom,
      majLe: modele.maj_le,
      origine: modele.produits as unknown as ModeleProduit["origine"],
      etapes,
      contenu: {
        etapes: etapes.length,
        variantes: nombre("variantes"),
        postes: nombre("postes"),
        ingredients: nombre("ingredients"),
        plages: nombre("plages"),
      },
    };
  });
}

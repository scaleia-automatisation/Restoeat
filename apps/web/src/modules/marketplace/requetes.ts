import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { avecNumeroAffiche, type Devise, type NumeroDeCommande } from "@restoeat/shared";
import { creerClientServeur } from "@/lib/supabase/serveur";
import type { QuartierLivre } from "@/modules/lieux/quartiers";
import { urlImage } from "@/modules/catalogue/requetes";

/** Lecture publique de la marketplace : uniquement par les fonctions dédiées (R17.1). */

export interface CuisineAccueil {
  nom: string;
  slug: string;
  restaurants: number;
}

/** D'où vient le produit de la bannière : choix du restaurant, du Super Admin, ou repli automatique. */
export type SourceProduitVedette = "restaurant" | "super_admin" | "automatique";

/** Produit vedette d'une mise en avant (bannière de l'accueil), s'il est en vente en ligne. */
export interface ProduitVedette {
  id: string;
  nom: string;
  prix: number;
  image: string | null;
  source: SourceProduitVedette;
}

export interface RestaurantAvant {
  slug: string;
  nom: string;
  ville: string | null;
  titre: string | null;
  logo: string | null;
  couverture: string | null;
  couleur: string | null;
  devise: Devise;
  ouvert: boolean;
  produit: ProduitVedette | null;
}

export interface AccueilMarketplace {
  cuisines: CuisineAccueil[];
  mis_en_avant: RestaurantAvant[];
  villes: string[];
}

export async function accueilMarketplace(): Promise<AccueilMarketplace> {
  const supabase = await creerClientServeur();
  const { data } = await supabase.rpc("marketplace_accueil");
  return (data as AccueilMarketplace | null) ?? { cuisines: [], mis_en_avant: [], villes: [] };
}

/** Pays et ville où au moins un restaurant est visible, avec leur nombre. */
export interface LieuMarketplace {
  pays: string;
  ville: string | null;
  restaurants: number;
}

export async function lieuxMarketplace(): Promise<LieuMarketplace[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase.rpc("marketplace_lieux");
  return (data as LieuMarketplace[] | null) ?? [];
}

export interface FiltresRecherche {
  recherche?: string;
  cuisine?: string;
  pays?: string;
  ville?: string;
  latitude?: number;
  longitude?: number;
  ouverts?: boolean;
}

export interface RestaurantTrouve {
  slug: string;
  nom: string;
  ville: string | null;
  pays: string;
  logo_chemin: string | null;
  couverture_chemin: string | null;
  cuisines: string[];
  ouvert: boolean;
  commande_en_ligne: boolean;
  distance_km: number | null;
  /** Faux : la distance part du centre de la ville du restaurant. */
  position_exacte: boolean;
  mis_en_avant: boolean;
}

/** Plafond de la fonction marketplace_restaurants ; la page découpe ensuite par 16. */
export const LIMITE_RECHERCHE = 200;

export async function rechercherRestaurants(
  filtres: FiltresRecherche,
  limite = LIMITE_RECHERCHE,
): Promise<RestaurantTrouve[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase.rpc("marketplace_restaurants", {
    recherche: filtres.recherche ?? null,
    cuisine: filtres.cuisine ?? null,
    ville_cherchee: filtres.ville ?? null,
    latitude_client: filtres.latitude ?? null,
    longitude_client: filtres.longitude ?? null,
    ouverts_seulement: filtres.ouverts ?? false,
    pays_cherche: filtres.pays ?? null,
    // Avec une position, le plus proche d'abord (avant les restaurants à la une).
    plus_proches: filtres.latitude !== undefined && filtres.longitude !== undefined,
    limite,
  });
  return ((data ?? []) as RestaurantTrouve[]).map((r) => ({
    ...r,
    distance_km: r.distance_km === null ? null : Number(r.distance_km),
  }));
}

export type ModeEnLigne = "sur_place" | "emporter" | "click_collect" | "livraison";

export interface Vitrine {
  restaurant: {
    id: string;
    slug: string;
    nom: string;
    description: string | null;
    adresse: string | null;
    code_postal: string | null;
    ville: string | null;
    pays: string;
    telephone: string | null;
    latitude: number | null;
    longitude: number | null;
    logo: string | null;
    couverture: string | null;
    couleur: string | null;
    devise: Devise;
    fuseau: string;
    presence: "vitrine" | "commande";
    ouvert: boolean;
    /** Secondes avant que la carte change toute seule (horaires, fin de rupture). */
    changement_dans: number | null;
    commandes_fermees_jusqu_au: string | null;
  };
  cuisines: { nom: string; slug: string }[];
  photos: { chemin: string; legende: string | null }[];
  horaires: { mode: ModeEnLigne; jour: number; ouverture: string; fermeture: string }[];
  modes: {
    mode: ModeEnLigne;
    delai_minimum: number;
    frais_livraison: number;
    minimum_commande: number;
    zone_livraison: string | null;
    /** Livraison seulement : quartiers livrés et leur prix (R17.21). */
    quartiers?: QuartierLivre[] | null;
    rayon_km: number | null;
    modalites_remise: string | null;
    ouvert: boolean;
  }[];
  moyens_paiement: string[];
  categories: {
    id: string;
    nom: string;
    description: string | null;
    image: string | null;
    /** Fermée en ce moment par ses horaires (R6.7). */
    fermee: boolean;
  }[];
  produits: ProduitVitrine[];
}

export interface ProduitVitrine {
  id: string;
  nom: string;
  description: string | null;
  prix: number;
  image: string | null;
  categorie_id: string | null;
  allergenes: string[];
  disponible: boolean;
  personnalisable: boolean;
}

export async function vitrine(slug: string): Promise<Vitrine | null> {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return null;
  const supabase = await creerClientServeur();
  // À table, la borne montre aussi les produits qui ne sont pas en ligne (R5.14).
  const qr = await emplacementScanne(slug);
  if (qr?.commande_possible) {
    const { data } = await supabase.rpc("vitrine_sur_place", { jeton: qr.jeton });
    if (data) return data as Vitrine;
  }
  const { data } = await supabase.rpc("vitrine_restaurant", { slug_restaurant: slug });
  return (data as Vitrine | null) ?? null;
}

export interface DetailProduit {
  id: string;
  nom: string;
  description: string | null;
  composition: string | null;
  prix: number;
  image: string | null;
  allergenes: string[];
  disponible: boolean;
  categorie: string | null;
  variantes: { id: string; nom: string; prix: number; disponible: boolean }[];
  etapes: {
    id: string;
    titre: string;
    description: string | null;
    obligatoire: boolean;
    choix_min: number;
    choix_max: number | null;
    choix: {
      id: string;
      nom: string;
      prix_supplement: number;
      quantite_max: number;
      quantite_incluse: number;
      prix_quantite_sup: number | null;
      seuil_supplement: number | null;
      image: string | null;
      disponible: boolean;
    }[];
  }[];
}

export async function detailProduit(
  slug: string,
  produitId: string,
): Promise<DetailProduit | null> {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || !/^[0-9a-f-]{36}$/.test(produitId)) return null;
  const supabase = await creerClientServeur();
  const qr = await emplacementScanne(slug);
  if (qr?.commande_possible) {
    const { data } = await supabase.rpc("produit_sur_place", {
      jeton: qr.jeton,
      produit: produitId,
    });
    if (data) return data as DetailProduit;
  }
  const { data } = await supabase.rpc("produit_vitrine", {
    slug_restaurant: slug,
    produit: produitId,
  });
  return (data as DetailProduit | null) ?? null;
}

// -----------------------------------------------------------------------------
// Espace restaurant et Super Admin
// -----------------------------------------------------------------------------
export interface ReglagesVitrine {
  presence: "aucune" | "vitrine" | "commande";
  description: string;
  logo: string | null;
  couverture: string | null;
  cuisines: { id: string; nom: string; choisie: boolean }[];
  photos: { id: string; chemin: string; legende: string | null }[];
  modesEnLigne: string[];
  /** Produit vedette choisi pour la bannière « à la une » (null : choix automatique). */
  produitVedette: string | null;
  /** Produits proposables comme vedette : actifs, non archivés, visibles sur la marketplace. */
  produitsEnLigne: { id: string; nom: string; prix: number; image: string | null }[];
  devise: Devise;
}

export async function reglagesVitrine(restaurantId: string): Promise<ReglagesVitrine | null> {
  const supabase = await creerClientServeur();
  const [
    { data: restaurant },
    { data: cuisines },
    { data: choisies },
    { data: photos },
    { data: modes },
    { data: produits },
  ] = await Promise.all([
    supabase
      .from("restaurants")
      .select(
        "presence_marketplace, description_vitrine, logo_chemin, couverture_chemin, produit_vedette_id, devise",
      )
      .eq("id", restaurantId)
      .maybeSingle(),
    supabase.from("categories_cuisine").select("id, nom").eq("actif", true).order("position"),
    supabase
      .from("restaurants_cuisines")
      .select("categorie_cuisine_id")
      .eq("restaurant_id", restaurantId),
    supabase
      .from("photos_vitrine")
      .select("id, chemin, legende")
      .eq("restaurant_id", restaurantId)
      .order("position")
      .order("cree_le"),
    supabase
      .from("modes_commande")
      .select("mode")
      .eq("restaurant_id", restaurantId)
      .eq("actif", true)
      .in("mode", ["click_collect", "livraison"]),
    supabase
      .from("produits")
      .select("id, nom, prix, image_chemin")
      .eq("restaurant_id", restaurantId)
      .eq("actif", true)
      .eq("visible_marketplace", true)
      .is("archive_le", null)
      .order("nom"),
  ]);
  if (!restaurant) return null;
  const ids = new Set((choisies ?? []).map((c) => c.categorie_cuisine_id as string));
  return {
    presence: restaurant.presence_marketplace as ReglagesVitrine["presence"],
    description: restaurant.description_vitrine ?? "",
    logo: restaurant.logo_chemin,
    couverture: restaurant.couverture_chemin,
    cuisines: (cuisines ?? []).map((c) => ({ id: c.id, nom: c.nom, choisie: ids.has(c.id) })),
    photos: photos ?? [],
    modesEnLigne: (modes ?? []).map((m) => m.mode as string),
    produitVedette: restaurant.produit_vedette_id,
    produitsEnLigne: (produits ?? []).map((p) => ({
      id: p.id,
      nom: p.nom,
      prix: p.prix,
      image: p.image_chemin,
    })),
    devise: restaurant.devise as Devise,
  };
}

const SOURCES_VEDETTE: Record<SourceProduitVedette, string> = {
  restaurant: "choisi par le restaurant",
  super_admin: "choisi par le Super Admin",
  automatique: "choix automatique",
};

export interface AdminMarketplace {
  cuisines: { id: string; nom: string; slug: string; position: number; actif: boolean }[];
  misesEnAvant: {
    id: string;
    titre: string | null;
    debut: string;
    fin: string | null;
    active: boolean;
    restaurant: { nom: string; slug: string } | null;
    /** Produit vedette affiché dans la bannière et sa source (mises en avant en cours). */
    produit: string | null;
  }[];
}

export async function adminMarketplace(): Promise<AdminMarketplace> {
  const supabase = await creerClientServeur();
  const [{ data: cuisines }, { data: misesEnAvant }, accueil] = await Promise.all([
    supabase
      .from("categories_cuisine")
      .select("id, nom, slug, position, actif")
      .order("position")
      .order("nom"),
    supabase
      .from("mises_en_avant")
      .select("id, titre, debut, fin, produit_id, restaurants(nom, slug)")
      .order("debut", { ascending: false })
      .limit(100),
    // Le Super Admin ne lit pas les cartes des restaurants : le produit vedette vient de la bannière publique.
    accueilMarketplace(),
  ]);
  const vedettes = new Map(accueil.mis_en_avant.map((m) => [m.slug, m.produit]));
  const maintenant = Date.now();
  return {
    cuisines: cuisines ?? [],
    misesEnAvant: (misesEnAvant ?? []).map((m) => {
      const restaurant = (m.restaurants as unknown as { nom: string; slug: string } | null) ?? null;
      const active =
        new Date(m.debut).getTime() <= maintenant &&
        (!m.fin || new Date(m.fin).getTime() > maintenant);
      let produit: string | null = null;
      if (active) {
        const vedette = vedettes.get(restaurant?.slug ?? "");
        produit = vedette ? `${vedette.nom} (${SOURCES_VEDETTE[vedette.source]})` : null;
      }
      return { id: m.id, titre: m.titre, debut: m.debut, fin: m.fin, active, restaurant, produit };
    }),
  };
}

/** Vrai si le client peut commander maintenant : en ligne, ou à table depuis un QR code (R13.5). */
export function commandePossible(
  donnees: Vitrine,
  qr: { commande_possible: boolean } | null,
): boolean {
  return (
    Boolean(qr?.commande_possible) ||
    (donnees.restaurant.presence === "commande" &&
      !donnees.restaurant.commandes_fermees_jusqu_au &&
      donnees.modes.some((m) => m.mode === "click_collect" || m.mode === "livraison"))
  );
}

/**
 * Borne du restaurant (`?borne=1`) : le client est sur place, la livraison ne lui est jamais
 * proposée, même si le restaurant l'active en ligne et à la caisse (R17.22).
 */
export function sansLivraison(donnees: Vitrine): Vitrine {
  return { ...donnees, modes: donnees.modes.filter((m) => m.mode !== "livraison") };
}

/** Carte rangée par catégorie, dans l'ordre du restaurant ; « Autres » pour les produits sans catégorie. */
export function sectionsCarte(donnees: Vitrine) {
  const sansCategorie = donnees.produits.filter(
    (p) => !p.categorie_id || !donnees.categories.some((c) => c.id === p.categorie_id),
  );
  return [
    ...donnees.categories.map((categorie) => ({
      ...categorie,
      produits: donnees.produits.filter((p) => p.categorie_id === categorie.id),
    })),
    {
      id: "autres",
      nom: "Autres",
      description: null,
      image: null,
      fermee: false,
      produits: sansCategorie,
    },
  ].filter((section) => section.produits.length > 0);
}

/** Produit de la vitrine au format de la fenêtre de composition (disponibilités comprises). */
export function produitPourComposition(detail: DetailProduit) {
  return {
    id: detail.id,
    nom: detail.nom,
    composition: detail.composition,
    prix: detail.prix,
    categorieId: null,
    disponible: detail.disponible,
    image: urlImage(detail.image),
    variantes: detail.variantes,
    etapes: detail.etapes.map((etape) => ({
      id: etape.id,
      titre: etape.titre,
      obligatoire: etape.obligatoire,
      choixMin: etape.choix_min,
      choixMax: etape.choix_max,
      choix: etape.choix.map((choix) => ({
        id: choix.id,
        nom: choix.nom,
        prixSupplement: choix.prix_supplement,
        quantiteMax: choix.quantite_max,
        quantiteIncluse: choix.quantite_incluse,
        prixQuantiteSup: choix.prix_quantite_sup,
        seuilSupplement: choix.seuil_supplement,
        image: urlImage(choix.image),
        actif: true,
        disponible: choix.disponible,
      })),
    })),
  };
}

export async function creneauxCommande(slug: string, mode: ModeEnLigne): Promise<string[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase.rpc("creneaux_commande", {
    slug_restaurant: slug,
    mode_choisi: mode,
  });
  return ((data ?? []) as { debut: string }[]).map((c) => c.debut);
}

export interface SuiviCommande {
  restaurant: {
    nom: string;
    slug: string;
    telephone: string | null;
    adresse: string;
    devise: Devise;
    fuseau: string;
  };
  numero: string;
  mode: ModeEnLigne;
  origine: string;
  statut: string;
  statut_paiement: string;
  prenom: string | null;
  programmee_pour: string | null;
  cree_le: string;
  prete_le: string | null;
  temps_estime_minutes: number | null;
  motif_annulation: string | null;
  total: number;
  remise: number;
  code_promo: string | null;
  code_promo_pourcentage: number | null;
  remise_points: number;
  points_utilises: number;
  points_gagnes: number;
  carte_fidelite: string | null;
  montant_paye: number;
  instructions: string | null;
  adresse_livraison: string | null;
  frais_livraison: number;
  emplacement: string | null;
  lignes: {
    quantite: number;
    nom: string;
    variante: string | null;
    prix: number;
    annulee: boolean;
    options: string[];
  }[];
}

export async function suiviCommande(code: string): Promise<SuiviCommande | null> {
  if (!/^[0-9a-f]{32}$/.test(code)) return null;
  const supabase = await creerClientServeur();
  const { data } = await supabase.rpc("suivi_commande", { code });
  const suivi = data as (Omit<SuiviCommande, "numero"> & NumeroDeCommande) | null;
  return suivi ? avecNumeroAffiche<SuiviCommande>(suivi) : null;
}

/** Ce qu'ouvre le QR code d'une table ou d'un chevalet (R13.5). */
export interface CarteQr {
  slug: string;
  restaurant: string;
  emplacement: string;
  commande_possible: boolean;
}

export const carteQr = cache(async (jeton: string | undefined): Promise<CarteQr | null> => {
  if (!jeton || !/^[0-9a-f]{32}$/.test(jeton)) return null;
  const supabase = await creerClientServeur();
  const { data } = await supabase.rpc("carte_qr", { jeton });
  return (data as CarteQr | null) ?? null;
});

/** Nom du cookie qui garde la table scannée, le temps du repas. */
export const COOKIE_QR = "restoeat_qr";

/** Table ou chevalet scanné pour ce restaurant, s'il y en a un. */
export async function emplacementScanne(
  slug: string,
): Promise<(CarteQr & { jeton: string }) | null> {
  const jeton = (await cookies()).get(COOKIE_QR)?.value;
  const carte = await carteQr(jeton);
  return carte && jeton && carte.slug === slug ? { ...carte, jeton } : null;
}

export interface CommandeClient {
  code: string;
  numero: string;
  restaurant: string;
  slug: string;
  devise: Devise;
  mode: ModeEnLigne;
  statut: string;
  total: number;
  cree_le: string;
  emplacement: string | null;
}

/** Historique du compte client : commandes passées connecté, en ligne ou par QR code. */
export async function mesCommandes(): Promise<CommandeClient[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase.rpc("mes_commandes", { limite: 50 });
  const commandes = data as (Omit<CommandeClient, "numero"> & NumeroDeCommande)[] | null;
  return (commandes ?? []).map(avecNumeroAffiche<CommandeClient>);
}

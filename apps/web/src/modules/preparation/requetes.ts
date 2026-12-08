import "server-only";
import {
  lireParametresEcran,
  type AffichageEcran,
  type OrientationEcran,
  type ParametresEcran,
  type TypeEcran,
} from "@restoeat/shared";
import { creerClientServeur } from "@/lib/supabase/serveur";

export interface Poste {
  id: string;
  nom: string;
  couleur: string;
  actif: boolean;
}

export interface Ecran {
  id: string;
  nom: string;
  type: TypeEcran;
  affichage: AffichageEcran;
  orientation: OrientationEcran;
  parametres: ParametresEcran;
  actif: boolean;
  appareil: { id: string; connecte: boolean; derniereActivite: string | null } | null;
  postes: string[];
  categories: string[];
}

export const LIBELLES_TYPE_ECRAN: Record<TypeEcran, string> = {
  toutes_commandes: "Toutes les commandes",
  preparation: "Préparation (postes ou catégories)",
  comptoir: "Comptoir",
  statut_client: "Écran public",
};

export const LIBELLES_AFFICHAGE: Record<AffichageEcran, string> = {
  par_commande: "Par commande",
  par_produit: "Par produit",
};

export const LIBELLES_ORIENTATION: Record<OrientationEcran, string> = {
  auto: "Automatique",
  paysage: "Paysage",
  portrait: "Portrait",
};

/** Un appareil qui a donné signe de vie depuis moins d'une minute est connecté. */
export function appareilConnecte(derniereActivite: string | null, maintenant = Date.now()) {
  return derniereActivite !== null && maintenant - new Date(derniereActivite).getTime() < 60_000;
}

export async function postesRestaurant(restaurantId: string): Promise<Poste[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("postes_preparation")
    .select("id, nom, couleur, actif")
    .eq("restaurant_id", restaurantId)
    .order("position")
    .order("nom");
  return (data ?? []) as Poste[];
}

interface LigneEcran {
  id: string;
  nom: string;
  type: TypeEcran;
  affichage: AffichageEcran;
  orientation: OrientationEcran;
  parametres: unknown;
  actif: boolean;
  appareil_id: string | null;
  affectations_ecrans: { poste_id: string | null; categorie_id: string | null }[];
}

export async function ecransRestaurant(restaurantId: string): Promise<Ecran[]> {
  const supabase = await creerClientServeur();
  const [{ data: ecrans }, { data: appareils }] = await Promise.all([
    supabase
      .from("ecrans")
      .select(
        "id, nom, type, affichage, orientation, parametres, actif, appareil_id, affectations_ecrans(poste_id, categorie_id)",
      )
      .eq("restaurant_id", restaurantId)
      .order("cree_le"),
    // Lisible seulement avec la permission « matériel » : sinon la liste est vide.
    supabase
      .from("appareils")
      .select("id, derniere_activite_le")
      .eq("restaurant_id", restaurantId)
      .is("revoque_le", null),
  ]);
  const activite = new Map(
    (appareils ?? []).map((appareil) => [
      appareil.id as string,
      appareil.derniere_activite_le as string | null,
    ]),
  );
  return ((ecrans ?? []) as LigneEcran[]).map((ecran) => {
    const derniereActivite = ecran.appareil_id ? (activite.get(ecran.appareil_id) ?? null) : null;
    return {
      id: ecran.id,
      nom: ecran.nom,
      type: ecran.type,
      affichage: ecran.affichage,
      orientation: ecran.orientation,
      parametres: lireParametresEcran(ecran.parametres),
      actif: ecran.actif,
      appareil: ecran.appareil_id
        ? {
            id: ecran.appareil_id,
            connecte: appareilConnecte(derniereActivite),
            derniereActivite,
          }
        : null,
      postes: ecran.affectations_ecrans.flatMap((a) => (a.poste_id ? [a.poste_id] : [])),
      categories: ecran.affectations_ecrans.flatMap((a) =>
        a.categorie_id ? [a.categorie_id] : [],
      ),
    };
  });
}

export async function postesDuProduit(produitId: string): Promise<string[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("produits_postes")
    .select("poste_id")
    .eq("produit_id", produitId);
  return (data ?? []).map((ligne) => ligne.poste_id as string);
}

export interface TacheCommande {
  id: string;
  produit: string;
  quantite: number;
  quantitePrete: number;
  statut: "en_attente" | "en_preparation" | "prete" | "annulee";
  poste: { id: string; nom: string; couleur: string } | null;
}

/** Préparation d'une commande, poste par poste (fiche commande). */
export async function tachesCommande(commandeId: string): Promise<TacheCommande[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("taches_preparation")
    .select(
      "id, quantite, quantite_prete, statut, recue_le, lignes_commande(nom_produit, nom_variante, position), postes_preparation(id, nom, couleur)",
    )
    .eq("commande_id", commandeId)
    .order("recue_le");
  type Ligne = {
    id: string;
    quantite: number;
    quantite_prete: number;
    statut: TacheCommande["statut"];
    lignes_commande: { nom_produit: string; nom_variante: string | null; position: number } | null;
    postes_preparation: { id: string; nom: string; couleur: string } | null;
  };
  return ((data ?? []) as unknown as Ligne[])
    .sort((a, b) => (a.lignes_commande?.position ?? 0) - (b.lignes_commande?.position ?? 0))
    .map((tache) => ({
      id: tache.id,
      produit: tache.lignes_commande
        ? tache.lignes_commande.nom_produit +
          (tache.lignes_commande.nom_variante ? ` (${tache.lignes_commande.nom_variante})` : "")
        : "Produit",
      quantite: tache.quantite,
      quantitePrete: tache.quantite_prete,
      statut: tache.statut,
      poste: tache.postes_preparation,
    }));
}

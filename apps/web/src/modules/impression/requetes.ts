import "server-only";
import type { DocumentImpression } from "@restoeat/shared";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { appareilConnecte } from "@/modules/preparation/requetes";

export type StatutImpression =
  "en_attente" | "reserve" | "imprime" | "erreur" | "a_verifier" | "annule";

export interface Imprimante {
  id: string;
  nom: string;
  usage: "ticket" | "etiquette";
  connexion: "reseau" | "usb" | "epos";
  adresse_ip: string | null;
  port: number;
  nom_systeme: string | null;
  largeur_mm: number;
  langage: "escpos" | "tspl" | "zpl";
  etiquette_largeur_mm: number;
  etiquette_hauteur_mm: number;
  pont_id: string | null;
  impression_auto: boolean;
  actif: boolean;
  derniere_erreur: string | null;
  derniere_erreur_le: string | null;
}

export interface RegleImpression {
  id: string;
  imprimante_id: string;
  document: "ticket_client" | "ticket_preparation" | "etiquette";
  declencheur: "commande_validee" | "commande_payee";
  poste_id: string | null;
  categorie_id: string | null;
  copies: number;
  actif: boolean;
}

export interface TravailImpression {
  id: string;
  imprimante_id: string;
  commande_id: string | null;
  document: DocumentImpression;
  contenu: unknown;
  statut: StatutImpression;
  tentatives: number;
  derniere_erreur: string | null;
  duplicata: boolean;
  cree_le: string;
  imprime_le: string | null;
  numero: string | null;
}

export interface PontImpression {
  id: string;
  nom: string;
  connecte: boolean;
  derniereActivite: string | null;
}

export async function imprimantesRestaurant(restaurantId: string): Promise<Imprimante[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("imprimantes")
    .select(
      "id, nom, usage, connexion, adresse_ip, port, nom_systeme, largeur_mm, langage, etiquette_largeur_mm, etiquette_hauteur_mm, pont_id, impression_auto, actif, derniere_erreur, derniere_erreur_le",
    )
    .eq("restaurant_id", restaurantId)
    .order("cree_le");
  return (data ?? []) as Imprimante[];
}

export async function reglesImpression(restaurantId: string): Promise<RegleImpression[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("regles_impression")
    .select("id, imprimante_id, document, declencheur, poste_id, categorie_id, copies, actif")
    .eq("restaurant_id", restaurantId)
    .order("cree_le");
  return (data ?? []) as RegleImpression[];
}

interface LigneTravail extends Omit<TravailImpression, "numero"> {
  commandes: { numero: string } | null;
}

/** Derniers travaux d'impression (historique), du plus récent au plus ancien. */
export async function travauxImpression(
  restaurantId: string,
  options: { commandeId?: string; limite?: number } = {},
): Promise<TravailImpression[]> {
  const supabase = await creerClientServeur();
  let requete = supabase
    .from("files_impression")
    .select(
      "id, imprimante_id, commande_id, document, contenu, statut, tentatives, derniere_erreur, duplicata, cree_le, imprime_le, commandes(numero:numero_affiche)",
    )
    .eq("restaurant_id", restaurantId)
    .order("cree_le", { ascending: false })
    .limit(options.limite ?? 50);
  if (options.commandeId) requete = requete.eq("commande_id", options.commandeId);
  const { data } = await requete;
  return ((data ?? []) as unknown as LigneTravail[]).map(({ commandes, ...travail }) => ({
    ...travail,
    numero: commandes?.numero ?? null,
  }));
}

export async function pontsImpression(restaurantId: string): Promise<PontImpression[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("appareils")
    .select("id, nom, derniere_activite_le")
    .eq("restaurant_id", restaurantId)
    .eq("type", "pont_impression")
    .is("revoque_le", null)
    .order("cree_le");
  return (data ?? []).map((pont) => ({
    id: pont.id as string,
    nom: pont.nom as string,
    derniereActivite: pont.derniere_activite_le as string | null,
    connecte: appareilConnecte(pont.derniere_activite_le as string | null),
  }));
}

export type SortieCommandes = "impression" | "affichage" | "impression_et_affichage";

export async function sortieCommandes(restaurantId: string): Promise<SortieCommandes> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("parametres_restaurants")
    .select("mode_sortie_commandes")
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  return (data?.mode_sortie_commandes as SortieCommandes | undefined) ?? "affichage";
}

import "server-only";
import type { DocumentImpression } from "@restoeat/shared";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { nombreDePages, pageCourante } from "@/modules/marketplace/pagination";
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

const COLONNES_TRAVAIL =
  "id, imprimante_id, commande_id, document, contenu, statut, tentatives, derniere_erreur, duplicata, cree_le, imprime_le, commandes(numero:numero_affiche)";

function versTravaux(lignes: unknown): TravailImpression[] {
  return ((lignes ?? []) as LigneTravail[]).map(({ commandes, ...travail }) => ({
    ...travail,
    numero: commandes?.numero ?? null,
  }));
}

/** Derniers travaux d'impression d'une commande, du plus récent au plus ancien. */
export async function travauxCommande(
  restaurantId: string,
  commandeId: string,
  limite: number,
): Promise<TravailImpression[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("files_impression")
    .select(COLONNES_TRAVAIL)
    .eq("restaurant_id", restaurantId)
    .eq("commande_id", commandeId)
    .order("cree_le", { ascending: false })
    .limit(limite);
  return versTravaux(data);
}

/** Nombre d'impressions affichées par page dans l'historique d'une journée. */
export const IMPRESSIONS_PAR_PAGE = 50;

/**
 * Impressions d'une journée (fin exclue), de la plus récente à la plus ancienne, page par page.
 * Null si l'historique n'a pas pu être lu.
 */
export async function travauxDuJour(
  restaurantId: string,
  bornes: { debut: string; fin: string },
  pageDemandee: string,
): Promise<{ travaux: TravailImpression[]; total: number; page: number; pages: number } | null> {
  const supabase = await creerClientServeur();
  const { count, error } = await supabase
    .from("files_impression")
    .select("id", { count: "exact", head: true })
    .eq("restaurant_id", restaurantId)
    .gte("cree_le", bornes.debut)
    .lt("cree_le", bornes.fin);
  if (error) return null;
  const total = count ?? 0;
  const page = pageCourante(pageDemandee, total, IMPRESSIONS_PAR_PAGE);
  const pages = nombreDePages(total, IMPRESSIONS_PAR_PAGE);
  if (total === 0) return { travaux: [], total, page, pages };
  const premier = (page - 1) * IMPRESSIONS_PAR_PAGE;
  const { data, error: erreurListe } = await supabase
    .from("files_impression")
    .select(COLONNES_TRAVAIL)
    .eq("restaurant_id", restaurantId)
    .gte("cree_le", bornes.debut)
    .lt("cree_le", bornes.fin)
    .order("cree_le", { ascending: false })
    .order("id")
    .range(premier, premier + IMPRESSIONS_PAR_PAGE - 1);
  if (erreurListe) return null;
  return { travaux: versTravaux(data), total, page, pages };
}

/** Dates des impressions en erreur ou à vérifier depuis un instant, la plus récente d'abord. */
export async function impressionsAVerifier(
  restaurantId: string,
  depuis: string,
): Promise<string[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("files_impression")
    .select("cree_le")
    .eq("restaurant_id", restaurantId)
    .in("statut", ["a_verifier", "erreur"])
    .gte("cree_le", depuis)
    .order("cree_le", { ascending: false });
  return (data ?? []).map((ligne) => ligne.cree_le as string);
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

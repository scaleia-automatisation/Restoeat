import "server-only";
import type { CodeMoyenPaiement } from "@restoeat/shared";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { STATUTS_TERMINES } from "@/modules/commandes/statuts";
import {
  LIBELLES_PAIEMENTS,
  LIBELLES_STATUTS,
  type StatutCommande,
  type StatutPaiement,
} from "@/modules/commandes/requetes";
import { trierTables } from "./tri";

export interface MoyenPaiement {
  id: string;
  code: CodeMoyenPaiement;
  libelle: string;
  actif: boolean;
  renduMonnaie: boolean;
  disponibleMarketplace: boolean;
}

export async function moyensPaiement(restaurantId: string): Promise<MoyenPaiement[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("moyens_paiement")
    .select("id, code, libelle, actif, rendu_monnaie, disponible_marketplace")
    .eq("restaurant_id", restaurantId)
    .order("position")
    .order("libelle");
  return (data ?? []).map((ligne) => ({
    id: ligne.id,
    code: ligne.code,
    libelle: ligne.libelle,
    actif: ligne.actif,
    renduMonnaie: ligne.rendu_monnaie,
    disponibleMarketplace: ligne.disponible_marketplace,
  }));
}

/** `click_collect` : « À emporter » commandé en ligne ; un seul mode pour les personnes (R8.2). */
export type ModeCommande = "sur_place" | "emporter" | "click_collect" | "livraison";

export interface ReglageModeCommande {
  mode: ModeCommande;
  actif: boolean;
  delaiMinimum: number;
  fraisLivraison: number;
  minimumCommande: number;
  zoneLivraison: string;
  rayonKm: number | null;
  modalitesRemise: string;
}

const ORDRE_MODES: ModeCommande[] = ["sur_place", "emporter", "click_collect", "livraison"];

export async function modesCommande(restaurantId: string): Promise<ReglageModeCommande[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("modes_commande")
    .select(
      "mode, actif, delai_minimum_minutes, frais_livraison, minimum_commande, zone_livraison, rayon_livraison_km, modalites_remise",
    )
    .eq("restaurant_id", restaurantId);
  return (data ?? [])
    .map((ligne) => ({
      mode: ligne.mode as ModeCommande,
      actif: ligne.actif,
      delaiMinimum: ligne.delai_minimum_minutes,
      fraisLivraison: ligne.frais_livraison,
      minimumCommande: ligne.minimum_commande,
      zoneLivraison: ligne.zone_livraison ?? "",
      rayonKm: ligne.rayon_livraison_km === null ? null : Number(ligne.rayon_livraison_km),
      modalitesRemise: ligne.modalites_remise ?? "",
    }))
    .sort((a, b) => ORDRE_MODES.indexOf(a.mode) - ORDRE_MODES.indexOf(b.mode));
}

export interface TableRestaurant {
  id: string;
  nom: string;
  places: number;
  zone: string | null;
  actif: boolean;
}

/** Commande qui occupe une table du plan. */
export interface CommandeTable {
  id: string;
  numero: string;
  statut: StatutCommande;
  libelleStatut: string;
  statutPaiement: StatutPaiement;
  libellePaiement: string;
}

export async function salleRestaurant(restaurantId: string) {
  const supabase = await creerClientServeur();
  const [
    { data: tables },
    { data: chevalets },
    { data: etat },
    { data: parametres },
    { data: enCours },
  ] = await Promise.all([
    supabase
      .from("tables_restaurant")
      .select("id, nom, places, zone, actif")
      .eq("restaurant_id", restaurantId)
      .order("nom"),
    supabase
      .from("chevalets")
      .select("id, numero, actif")
      .eq("restaurant_id", restaurantId)
      .order("numero"),
    supabase.rpc("etat_tables", { restaurant: restaurantId }),
    supabase
      .from("parametres_restaurants")
      .select("tables_actives, chevalets_actifs")
      .eq("restaurant_id", restaurantId)
      .maybeSingle(),
    supabase
      .from("commandes")
      .select("id, numero:numero_affiche, statut, statut_paiement, table_id")
      .eq("restaurant_id", restaurantId)
      .not("table_id", "is", null)
      .not("statut", "in", `(${STATUTS_TERMINES.join(",")})`)
      .order("cree_le"),
  ]);
  const commandesParTable = new Map<string, CommandeTable[]>();
  for (const ligne of enCours ?? []) {
    const commandes = commandesParTable.get(ligne.table_id) ?? [];
    commandes.push({
      id: ligne.id,
      numero: ligne.numero,
      statut: ligne.statut,
      libelleStatut: LIBELLES_STATUTS[ligne.statut as StatutCommande],
      statutPaiement: ligne.statut_paiement,
      libellePaiement: LIBELLES_PAIEMENTS[ligne.statut_paiement as StatutPaiement],
    });
    commandesParTable.set(ligne.table_id, commandes);
  }
  return {
    tables: trierTables((tables ?? []) as TableRestaurant[]),
    chevalets: (chevalets ?? []) as { id: string; numero: number; actif: boolean }[],
    plan: trierTables(
      (etat ?? []) as {
        id: string;
        nom: string;
        places: number;
        zone: string | null;
        occupee: boolean;
      }[],
    ).map((table) => ({ ...table, commandes: commandesParTable.get(table.id) ?? [] })),
    tablesActives: parametres?.tables_actives ?? false,
    chevaletsActifs: parametres?.chevalets_actifs ?? false,
  };
}

/** La table se libère-t-elle seule quand sa commande est payée (R13.7) ? */
export async function liberationAutoTables(restaurantId: string): Promise<boolean> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("parametres_restaurants")
    .select("liberation_auto_tables")
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  return data?.liberation_auto_tables ?? false;
}

/** QR codes des tables et chevalets actifs (R13.5), prêts à imprimer. */
export async function qrCodesSalle(restaurantId: string) {
  const supabase = await creerClientServeur();
  const [{ data: tables }, { data: chevalets }] = await Promise.all([
    supabase
      .from("tables_restaurant")
      .select("id, nom, zone, qr_jeton")
      .eq("restaurant_id", restaurantId)
      .eq("actif", true)
      .order("nom"),
    supabase
      .from("chevalets")
      .select("id, numero, qr_jeton")
      .eq("restaurant_id", restaurantId)
      .eq("actif", true)
      .order("numero"),
  ]);
  return [
    ...trierTables(
      (tables ?? []) as { id: string; nom: string; zone: string | null; qr_jeton: string }[],
    ).map((t) => ({ id: t.id, libelle: `Table ${t.nom}`, detail: t.zone, jeton: t.qr_jeton })),
    ...((chevalets ?? []) as { id: string; numero: number; qr_jeton: string }[]).map((c) => ({
      id: c.id,
      libelle: `Chevalet ${c.numero}`,
      detail: null,
      jeton: c.qr_jeton,
    })),
  ];
}

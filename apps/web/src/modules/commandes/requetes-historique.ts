import "server-only";
import { creerClientServeur } from "@/lib/supabase/serveur";
import type { ModeCommande, ResumeCommande } from "./requetes";

export interface HistoriquePeriode {
  /** Faux pour un employé qui n'a accès ni au tableau de bord ni aux statistiques. */
  montants_visibles: boolean;
  commandes: number;
  annulees: number;
  chiffre_affaires: number | null;
  /** Détail du chiffre d'affaires : payé + non payé + remboursé. */
  paye: number | null;
  non_paye: number | null;
  rembourse: number | null;
  panier_moyen: number | null;
  /** Tranche de 2 heures la plus chargée : heure de début et nombre de commandes. */
  tranche: { heure: number; commandes: number } | null;
  jours: { jour: string; commandes: number; annulees: number; chiffre_affaires: number | null }[];
}

/** Chiffres d'une période (R8.12), au plus 401 journées de service. */
export async function historiquePeriode(
  restaurantId: string,
  debut: string,
  fin: string,
): Promise<HistoriquePeriode | null> {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("historique_periode", {
    restaurant: restaurantId,
    debut,
    fin,
  });
  return error ? null : (data as HistoriquePeriode);
}

/** Toutes les commandes d'une journée de service, hors tests, récentes d'abord. */
export async function commandesDuJourService(
  restaurantId: string,
  jour: string,
): Promise<ResumeCommande[] | null> {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("commandes")
    .select(
      "id, numero:numero_affiche, mode, statut, statut_paiement, total, remise, prenom_client, emplacement, programmee_pour, cree_le",
    )
    .eq("restaurant_id", restaurantId)
    .eq("jour_service", jour)
    .eq("test", false)
    .order("numero", { ascending: false });
  if (error) return null;
  return data.map((ligne) => ({
    id: ligne.id,
    numero: ligne.numero,
    // Une commande à emporter passée en ligne reste « À emporter ».
    mode: (ligne.mode === "click_collect" ? "emporter" : ligne.mode) as ModeCommande,
    statut: ligne.statut,
    statutPaiement: ligne.statut_paiement,
    // Ce que le client doit vraiment, remise déduite, comme dans les totaux.
    total: ligne.total - ligne.remise,
    prenomClient: ligne.prenom_client,
    emplacement: ligne.emplacement,
    programmeePour: ligne.programmee_pour,
    creeLe: ligne.cree_le,
    // La page porte déjà la date : seule l'heure est utile.
    jourPasse: false,
  }));
}

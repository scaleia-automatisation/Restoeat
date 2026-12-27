import type { TonBadge } from "@/components/ui";
import type { ModeCommande, StatutCommande, StatutPaiement } from "./requetes";

export const STATUTS_TERMINES: readonly StatutCommande[] = ["servie", "recuperee", "annulee"];

/**
 * Actions de statut proposées pour une commande (R8.3) : l'étape suivante, puis la fin.
 * Une commande en ligne ou par QR code en attente doit d'abord être acceptée (R17.8) :
 * seul « Accepter » est proposé (refuser = annuler avec un motif).
 */
export function actionsStatut(
  statut: StatutCommande,
  mode: ModeCommande,
  origine: "caisse" | "marketplace" | "qr_code" | "borne" = "caisse",
): { statut: StatutCommande; libelle: string }[] {
  if (STATUTS_TERMINES.includes(statut)) return [];
  const fin: { statut: StatutCommande; libelle: string } =
    mode === "sur_place"
      ? { statut: "servie", libelle: "Servie" }
      : { statut: "recuperee", libelle: "Récupérée" };
  const suivante: Record<string, { statut: StatutCommande; libelle: string }> = {
    en_attente: { statut: "nouvelle", libelle: "Envoyer en préparation" },
    nouvelle: { statut: "en_preparation", libelle: "En préparation" },
    en_preparation: { statut: "prete", libelle: "Prête" },
  };
  if (statut === "en_attente" && origine !== "caisse") {
    return [{ statut: "nouvelle", libelle: "Accepter la commande" }];
  }
  const etape = suivante[statut];
  return etape ? [etape, fin] : [fin];
}

export const TONS_STATUTS: Record<StatutCommande, TonBadge> = {
  en_attente: "alerte",
  nouvelle: "info",
  en_preparation: "info",
  prete: "succes",
  servie: "neutre",
  recuperee: "neutre",
  annulee: "danger",
};

export const TONS_PAIEMENTS: Record<StatutPaiement, TonBadge> = {
  non_payee: "urgent",
  partiellement_payee: "alerte",
  payee: "succes",
  remboursee: "neutre",
};

/** Une commande se propose à l'encaissement tant qu'elle n'est ni soldée ni annulée. */
export function resteAEncaisser(commande: {
  statut: StatutCommande;
  statutPaiement: StatutPaiement;
}): boolean {
  return (
    commande.statut !== "annulee" &&
    ["non_payee", "partiellement_payee"].includes(commande.statutPaiement)
  );
}

/** Montant total d'une liste de commandes, remises déduites, sans les commandes annulées. */
export function totalCommandes(commandes: { statut: StatutCommande; total: number }[]): number {
  return commandes
    .filter((commande) => commande.statut !== "annulee")
    .reduce((somme, commande) => somme + commande.total, 0);
}

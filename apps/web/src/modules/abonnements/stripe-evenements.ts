import type Stripe from "stripe";

/** Paiement confirmé extrait d'une facture Stripe payée (invoice.paid). */
export interface PaiementStripe {
  restaurantId: string;
  factureId: string;
  montant: number;
  devise: string;
  /** Fin de la période payée (ISO 8601). */
  finPeriode: string;
  clientId: string | null;
  abonnementId: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Lit une facture payée. Renvoie null si elle ne concerne pas un abonnement Restoeat
 * (pas de restaurant dans les métadonnées de l'abonnement Stripe) ou si elle est incomplète.
 */
export function paiementDepuisFacture(facture: Stripe.Invoice): PaiementStripe | null {
  const details = facture.parent?.subscription_details;
  const restaurantId = details?.metadata?.restaurant_id;
  if (!facture.id || !restaurantId || !UUID.test(restaurantId)) return null;
  const finPeriode = Math.max(0, ...facture.lines.data.map((ligne) => ligne.period?.end ?? 0));
  if (!finPeriode || facture.amount_paid <= 0) return null;
  const abonnement = details?.subscription;
  return {
    restaurantId,
    factureId: facture.id,
    montant: facture.amount_paid,
    devise: facture.currency.toUpperCase(),
    finPeriode: new Date(finPeriode * 1000).toISOString(),
    clientId:
      typeof facture.customer === "string" ? facture.customer : (facture.customer?.id ?? null),
    abonnementId: typeof abonnement === "string" ? abonnement : (abonnement?.id ?? null),
  };
}

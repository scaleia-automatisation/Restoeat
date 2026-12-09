import "server-only";
import Stripe from "stripe";

/**
 * Stripe est facultatif (décision D13) : sans clé, seul le paiement manuel est proposé.
 * Les clés ne sont lues que côté serveur et ne sont jamais affichées.
 */
export function stripeConfigure(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET);
}

let client: Stripe | null = null;

export function clientStripe(): Stripe {
  const cle = process.env.STRIPE_SECRET_KEY;
  if (!cle) throw new Error("Stripe n'est pas configuré (STRIPE_SECRET_KEY manquante).");
  client ??= new Stripe(cle, { appInfo: { name: "Eatresto" } });
  return client;
}

export function secretWebhookStripe(): string {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new Error("Stripe n'est pas configuré (STRIPE_WEBHOOK_SECRET manquante).");
  return secret;
}

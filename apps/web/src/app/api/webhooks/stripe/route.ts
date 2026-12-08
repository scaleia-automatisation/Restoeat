import type Stripe from "stripe";
import { creerClientAdmin } from "@/lib/supabase/admin";
import { clientStripe, secretWebhookStripe, stripeConfigure } from "@/lib/stripe";
import { paiementDepuisFacture } from "@/modules/abonnements/stripe-evenements";

/**
 * Webhook Stripe : la signature est vérifiée avant toute lecture, chaque événement n'est traité
 * qu'une fois (table evenements_stripe), et seule une facture payée prolonge un abonnement (R2.6).
 */
export async function POST(requete: Request): Promise<Response> {
  if (!stripeConfigure()) return new Response("Stripe non configuré", { status: 404 });

  const signature = requete.headers.get("stripe-signature");
  if (!signature) return new Response("Signature manquante", { status: 400 });
  let evenement: Stripe.Event;
  try {
    evenement = clientStripe().webhooks.constructEvent(
      await requete.text(),
      signature,
      secretWebhookStripe(),
    );
  } catch {
    return new Response("Signature invalide", { status: 400 });
  }

  const admin = creerClientAdmin();
  const { error: erreurInsertion } = await admin
    .from("evenements_stripe")
    .insert({ id: evenement.id, type: evenement.type });
  if (erreurInsertion) {
    if (erreurInsertion.code !== "23505") return new Response("Erreur", { status: 500 });
    const { data: deja } = await admin
      .from("evenements_stripe")
      .select("traite_le")
      .eq("id", evenement.id)
      .maybeSingle();
    if (deja?.traite_le) return Response.json({ recu: true, deja_traite: true });
  }

  try {
    if (evenement.type === "invoice.paid") {
      const facture = evenement.data.object;
      const paiement = paiementDepuisFacture(facture);
      if (paiement) {
        const { error } = await admin.rpc("stripe_paiement_confirme", {
          restaurant: paiement.restaurantId,
          facture: paiement.factureId,
          montant_paye: paiement.montant,
          devise_paiement: paiement.devise,
          fin_periode: paiement.finPeriode,
          client_stripe: paiement.clientId,
          abonnement_stripe: paiement.abonnementId,
          code_formule: facture.parent?.subscription_details?.metadata?.formule ?? null,
        });
        if (error) throw new Error(error.message);
      }
    }
    await admin
      .from("evenements_stripe")
      .update({ traite_le: new Date().toISOString(), erreur: null })
      .eq("id", evenement.id);
    return Response.json({ recu: true });
  } catch (erreur) {
    await admin
      .from("evenements_stripe")
      .update({ erreur: erreur instanceof Error ? erreur.message.slice(0, 500) : "inconnue" })
      .eq("id", evenement.id);
    // Stripe renverra l'événement plus tard.
    return new Response("Traitement impossible", { status: 500 });
  }
}

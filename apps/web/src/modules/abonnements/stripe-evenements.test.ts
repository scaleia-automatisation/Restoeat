import { describe, expect, it } from "vitest";
import type Stripe from "stripe";
import { paiementDepuisFacture } from "./stripe-evenements";

const RESTAURANT = "6f0f7c1e-2b9a-4d5e-8c3f-1a2b3c4d5e6f";

function facture(modifs: Record<string, unknown> = {}): Stripe.Invoice {
  return {
    id: "in_123",
    amount_paid: 4990,
    currency: "eur",
    customer: "cus_1",
    lines: { data: [{ period: { start: 1_765_000_000, end: 1_767_600_000 } }] },
    parent: {
      type: "subscription_details",
      subscription_details: { metadata: { restaurant_id: RESTAURANT }, subscription: "sub_1" },
    },
    ...modifs,
  } as unknown as Stripe.Invoice;
}

describe("paiementDepuisFacture", () => {
  it("lit une facture d'abonnement Restoeat payée", () => {
    expect(paiementDepuisFacture(facture())).toEqual({
      restaurantId: RESTAURANT,
      factureId: "in_123",
      montant: 4990,
      devise: "EUR",
      finPeriode: new Date(1_767_600_000 * 1000).toISOString(),
      clientId: "cus_1",
      abonnementId: "sub_1",
    });
  });

  it("ignore une facture sans restaurant, avec un identifiant douteux ou à zéro", () => {
    expect(paiementDepuisFacture(facture({ parent: null }))).toBeNull();
    expect(
      paiementDepuisFacture(
        facture({
          parent: {
            type: "subscription_details",
            subscription_details: { metadata: { restaurant_id: "x' or 1=1" }, subscription: "s" },
          },
        }),
      ),
    ).toBeNull();
    expect(paiementDepuisFacture(facture({ amount_paid: 0 }))).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { schemaChangementStatut, schemaPaiementManuel } from "./abonnement";

describe("schemaPaiementManuel", () => {
  const base = { devise: "XOF", moyen: "wave", reference: " W-1 ", mois: "1" };
  it("convertit le montant en unités minimales", () => {
    expect(schemaPaiementManuel.parse({ ...base, montant: "32 732" })).toMatchObject({
      montant: 32732,
      reference: "W-1",
      mois: 1,
    });
    expect(schemaPaiementManuel.parse({ ...base, devise: "EUR", montant: "49,90" }).montant).toBe(
      4990,
    );
  });
  it("refuse un montant invalide, nul, une décimale en FCFA ou la carte", () => {
    expect(schemaPaiementManuel.safeParse({ ...base, montant: "abc" }).success).toBe(false);
    expect(schemaPaiementManuel.safeParse({ ...base, montant: "0" }).success).toBe(false);
    expect(schemaPaiementManuel.safeParse({ ...base, montant: "100,5" }).success).toBe(false);
    expect(
      schemaPaiementManuel.safeParse({ ...base, montant: "100", moyen: "carte_stripe" }).success,
    ).toBe(false);
  });
});

describe("schemaChangementStatut", () => {
  it("exige un motif pour suspendre, pas pour réactiver", () => {
    expect(schemaChangementStatut.safeParse({ statut: "suspendu", motif: "" }).success).toBe(false);
    expect(schemaChangementStatut.safeParse({ statut: "actif", motif: "" }).success).toBe(true);
  });
});

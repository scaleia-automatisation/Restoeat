import { describe, expect, it } from "vitest";
import { schemaEncaissement, schemaRemise } from "./caisse";

describe("schemaEncaissement", () => {
  it("convertit le montant en unités mineures", () => {
    expect(
      schemaEncaissement("EUR").parse({
        moyen: "7b0e3c1e-8a5f-4f43-9d2c-1f2e3d4c5b6a",
        montant: "12,50",
        payeur: "",
        reference: "",
      }).montant,
    ).toBe(1250);
  });

  it("refuse un montant nul", () => {
    expect(
      schemaEncaissement("XOF").safeParse({
        moyen: "7b0e3c1e-8a5f-4f43-9d2c-1f2e3d4c5b6a",
        montant: "0",
        payeur: "",
        reference: "",
      }).success,
    ).toBe(false);
  });
});

describe("schemaRemise", () => {
  it("reconnaît un pourcentage ou un montant", () => {
    expect(schemaRemise("XOF").parse({ valeur: "10 %", motif: "Fidèle" })).toEqual({
      type: "pourcentage",
      valeur: 1000,
      motif: "Fidèle",
    });
    expect(schemaRemise("XOF").parse({ valeur: "500", motif: "Geste" })).toEqual({
      type: "montant",
      valeur: 500,
      motif: "Geste",
    });
  });

  it("exige un motif", () => {
    expect(schemaRemise("XOF").safeParse({ valeur: "500", motif: "" }).success).toBe(false);
  });
});

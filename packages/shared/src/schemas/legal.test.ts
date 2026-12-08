import { describe, expect, it } from "vitest";
import { schemaDemandeRgpd, schemaSuppressionCompte, schemaTraitementDemandeRgpd } from "./legal";

describe("schemaDemandeRgpd", () => {
  it("accepte une demande sans e-mail (utilisateur connecté)", () => {
    const r = schemaDemandeRgpd.safeParse({ type: "acces", message: " Mes données " });
    expect(r.success && r.data).toEqual({ type: "acces", message: "Mes données", email: "" });
  });
  it("met l'e-mail en minuscules et refuse un e-mail invalide", () => {
    const r = schemaDemandeRgpd.safeParse({ type: "autre", message: "x", email: "A@B.SN" });
    expect(r.success && r.data.email).toBe("a@b.sn");
    expect(schemaDemandeRgpd.safeParse({ type: "autre", message: "x", email: "ab" }).success).toBe(
      false,
    );
  });
  it("refuse un type inconnu ou un message vide", () => {
    expect(schemaDemandeRgpd.safeParse({ type: "x", message: "y" }).success).toBe(false);
    expect(schemaDemandeRgpd.safeParse({ type: "acces", message: "  " }).success).toBe(false);
  });
});

describe("schemaSuppressionCompte", () => {
  it("demande le mot SUPPRIMER", () => {
    expect(schemaSuppressionCompte.safeParse({ confirmation: "supprimer" }).success).toBe(true);
    expect(schemaSuppressionCompte.safeParse({ confirmation: "oui" }).success).toBe(false);
  });
});

describe("schemaTraitementDemandeRgpd", () => {
  it("exige un motif pour un refus", () => {
    expect(schemaTraitementDemandeRgpd.safeParse({ statut: "refusee" }).success).toBe(false);
    expect(
      schemaTraitementDemandeRgpd.safeParse({ statut: "refusee", reponse: "Hors délai" }).success,
    ).toBe(true);
    expect(schemaTraitementDemandeRgpd.safeParse({ statut: "traitee" }).success).toBe(true);
  });
});

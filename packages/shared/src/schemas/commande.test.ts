import { describe, expect, it } from "vitest";
import { schemaNouvelleCommande } from "./commande";

const base = {
  cle: "7b0e3c1e-8a5f-4f43-9d2c-1f2e3d4c5b6a",
  mode: "sur_place",
  lignes: [{ produitId: "0b8f5c1e-8a5f-4f43-9d2c-1f2e3d4c5b6a", quantite: 2 }],
};

describe("schemaNouvelleCommande", () => {
  it("complète les valeurs par défaut", () => {
    const commande = schemaNouvelleCommande.parse(base);
    expect(commande.tableId).toBeNull();
    expect(commande.client).toEqual({ prenom: "", nom: "", telephone: "" });
    expect(commande.lignes[0]).toMatchObject({ varianteId: null, instructions: "", options: [] });
  });

  it("refuse un panier vide et une table hors sur place", () => {
    expect(schemaNouvelleCommande.safeParse({ ...base, lignes: [] }).success).toBe(false);
    expect(
      schemaNouvelleCommande.safeParse({
        ...base,
        mode: "emporter",
        tableId: "1b8f5c1e-8a5f-4f43-9d2c-1f2e3d4c5b6a",
      }).success,
    ).toBe(false);
  });

  it("refuse un téléphone invalide", () => {
    const resultat = schemaNouvelleCommande.safeParse({
      ...base,
      client: { telephone: "abc" },
    });
    expect(resultat.success).toBe(false);
  });
});

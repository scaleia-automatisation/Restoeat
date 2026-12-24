import { describe, expect, it } from "vitest";
import { lignesParEtape } from "./composants/liste-choix";

describe("choix d'un produit personnalisé", () => {
  it("met les choix d'une même étape sur la même ligne, sans le titre", () => {
    expect(
      lignesParEtape([
        { etape: "Choisis la base", libelle: "Pain noir" },
        { etape: "Choisis tes ingrédients", libelle: "Tomates" },
        { etape: "Choisis tes ingrédients", libelle: "Oignons rouges" },
      ]),
    ).toEqual(["Pain noir", "Tomates, Oignons rouges"]);
  });
});

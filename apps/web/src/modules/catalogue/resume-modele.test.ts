import { describe, expect, it } from "vitest";
import { partiesRemplacees, resumeConfiguration } from "./resume-modele";

const vide = { etapes: 0, variantes: 0, postes: 0, ingredients: 0, plages: 0 };

describe("modèles de produit", () => {
  it("résume ce qui est configuré", () => {
    expect(resumeConfiguration({ ...vide, etapes: 3, postes: 1 })).toBe(
      "3 étapes · 1 poste de préparation",
    );
    expect(resumeConfiguration(vide)).toBe("");
  });

  it("annonce seulement ce que le modèle remplace", () => {
    const produit = { ...vide, etapes: 2, variantes: 1, plages: 1 };
    expect(partiesRemplacees(produit, { ...vide, etapes: 4 })).toBe("2 étapes");
    expect(partiesRemplacees(produit, { ...vide, etapes: 1, variantes: 2, plages: 1 })).toBe(
      "2 étapes, 1 variante et 1 plage de vente",
    );
    expect(partiesRemplacees(vide, { ...vide, etapes: 4 })).toBeNull();
  });
});

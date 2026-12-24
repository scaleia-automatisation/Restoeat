import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LigneDeChoix, lignesParEtape } from "./composants/liste-choix";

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

  it("garde chaque nom entier : la ligne ne se coupe qu'entre deux ingrédients", () => {
    const html = renderToStaticMarkup(createElement(LigneDeChoix, null, "Tomates, Oignons rouges"));
    expect(html).toMatch(/>Tomates,<\/span> <span[^>]*>Oignons rouges<\/span>$/);
    expect(html.replace(/<[^>]+>/g, "")).toBe("Tomates, Oignons rouges");
  });
});

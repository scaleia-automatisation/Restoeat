import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChampCouleur } from "./champ-couleur";

const rendu = (props: { defaultValue?: string; erreur?: string }) =>
  renderToStaticMarkup(
    createElement(ChampCouleur, { libelle: "Couleur", name: "couleur", ...props }),
  );

describe("ChampCouleur", () => {
  it("affiche le cercle, le code et l'aperçu de la couleur enregistrée", () => {
    const html = rendu({ defaultValue: "#2563eb" });
    expect(html).toContain('aria-label="Couleur : cercle des teintes"');
    expect(html).toContain('aria-valuetext="#2563eb"');
    expect(html).toContain("background-color:#2563eb");
    expect(html).toContain('<input type="hidden" name="couleur" value="#2563eb"/>');
  });

  it("reste vide quand aucune couleur n'est choisie", () => {
    const html = rendu({});
    expect(html).toContain('aria-valuetext="Aucune couleur"');
    expect(html).toContain('<input type="hidden" name="couleur" value=""/>');
    expect(html).not.toContain("background-color");
  });

  it("garde une saisie refusée avec son message d'erreur", () => {
    const html = rendu({ defaultValue: "rouge", erreur: "Couleur au format #RRVVBB." });
    expect(html).toContain('name="couleur" value="rouge"');
    expect(html).toContain('aria-invalid="true"');
  });
});

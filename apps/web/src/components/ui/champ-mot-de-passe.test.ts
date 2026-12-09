import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChampMotDePasse } from "./champ-mot-de-passe";
import { Champ } from "./champ";

describe("ChampMotDePasse", () => {
  it("masque la saisie et propose un bouton accessible pour l'afficher", () => {
    const html = renderToStaticMarkup(
      createElement(ChampMotDePasse, { libelle: "Mot de passe", name: "motDePasse", id: "mdp" }),
    );
    expect(html).toContain('type="password"');
    expect(html).toContain('name="motDePasse"');
    expect(html).toMatch(/<button[^>]*type="button"/);
    expect(html).toContain('aria-label="Afficher le mot de passe"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('aria-controls="mdp"');
    expect(html).toContain('<label for="mdp"');
  });

  it("nomme le bouton d'après la nature du champ (code)", () => {
    const html = renderToStaticMarkup(
      createElement(ChampMotDePasse, { libelle: "Code PIN", name: "codePin", nature: "code" }),
    );
    expect(html).toContain('aria-label="Afficher le code"');
  });

  it("ne change rien au champ simple sans suffixe", () => {
    const html = renderToStaticMarkup(createElement(Champ, { libelle: "Nom", name: "nom" }));
    expect(html).not.toContain("<button");
    expect(html).not.toContain("relative");
  });
});

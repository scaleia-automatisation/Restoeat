import { describe, expect, it } from "vitest";
import { LANGUES, languesProposees } from "./langues";
import { traduireMessage } from "./messages";
import { TEXTES } from "./textes";

describe("langues de la borne", () => {
  it("garde l'ordre de la borne, ignore l'inconnu et n'est jamais vide", () => {
    expect(languesProposees(["wo", "xx", "fr"], "CI")).toEqual(["fr", "wo"]);
    expect(languesProposees(["en"], "SN")).toEqual(["en"]);
    expect(languesProposees(["xx"], "SN")).toEqual(["fr"]);
  });

  it("propose le wolof d'office au Sénégal seulement", () => {
    expect(languesProposees(null, "SN")).toEqual(["fr", "en", "wo"]);
    expect(languesProposees(null, "CM")).toEqual(["fr", "en"]);
  });

  it("a un texte pour chaque clé, dans chaque langue", () => {
    const vides = (objet: object): string[] =>
      Object.entries(objet).flatMap(([cle, valeur]) => {
        if (typeof valeur === "object") return vides(valeur as object);
        const texte = typeof valeur === "function" ? String(valeur("1", "2", "3")) : valeur;
        return typeof texte === "string" && texte.trim() && !texte.includes("undefined")
          ? []
          : [cle];
      });
    for (const { code } of LANGUES) expect(vides(TEXTES[code])).toEqual([]);
  });

  it("dit les refus de la base dans la langue du client", () => {
    expect(traduireMessage("Code promo inconnu.", "en")).toBe("Unknown promo code.");
    expect(traduireMessage("« Sauce » : 2 choix au maximum.", "en")).toBe("“Sauce”: 2 maximum.");
    expect(traduireMessage("« Sauce » : faites un choix.", "wo")).toBe("« Sauce » : tànnal.");
    expect(traduireMessage("Un produit n'est plus à la carte", "en")).toContain("no longer");
    expect(traduireMessage("Message jamais vu", "en")).toContain("go to the counter");
    expect(traduireMessage("Message jamais vu", "fr")).toBe("Message jamais vu");
  });
});

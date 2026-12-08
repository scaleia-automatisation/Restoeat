import { describe, expect, it } from "vitest";
import { lireSonAlerte, phraseAlerte } from "./son-alerte";

describe("son des alertes", () => {
  it("garde le bip par défaut", () => {
    expect(lireSonAlerte(null)).toBe("bip");
    expect(lireSonAlerte("n'importe quoi")).toBe("bip");
    expect(lireSonAlerte("voix")).toBe("voix");
    expect(lireSonAlerte("aucun")).toBe("aucun");
  });
  it("annonce le numéro et l'origine", () => {
    expect(phraseAlerte([{ numero: 12, origine: "qr_code" }])).toBe(
      "Nouvelle commande numéro 12, par QR code.",
    );
    expect(phraseAlerte([{ numero: 3, origine: "marketplace" }])).toBe(
      "Nouvelle commande numéro 3, en ligne.",
    );
    expect(
      phraseAlerte([
        { numero: 1, origine: "qr_code" },
        { numero: 2, origine: "marketplace" },
      ]),
    ).toBe("2 nouvelles commandes.");
  });
});

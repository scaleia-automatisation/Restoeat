import { describe, expect, it } from "vitest";
import {
  hexVersTsl,
  normaliserCouleur,
  pointVersTeinte,
  teinteVersPoint,
  tslVersHex,
} from "./couleur";

describe("normaliserCouleur", () => {
  it("accepte un code avec ou sans dièse, court ou complet", () => {
    expect(normaliserCouleur("#DC2626")).toBe("#dc2626");
    expect(normaliserCouleur(" dc2626 ")).toBe("#dc2626");
    expect(normaliserCouleur("#f0a")).toBe("#ff00aa");
  });

  it("refuse une saisie vide, incomplète ou inconnue", () => {
    for (const saisie of ["", "#", "#dc26", "rouge", "#gggggg", "#dc262600"]) {
      expect(normaliserCouleur(saisie)).toBeNull();
    }
  });
});

describe("conversions", () => {
  it("garde exactement le même code après un aller-retour", () => {
    for (const hex of ["#000000", "#ffffff", "#dc2626", "#2563eb", "#111827", "#64748b"]) {
      expect(tslVersHex(hexVersTsl(hex))).toBe(hex);
    }
    for (let n = 0; n < 0xffffff; n += 4099) {
      const hex = `#${n.toString(16).padStart(6, "0")}`;
      expect(tslVersHex(hexVersTsl(hex))).toBe(hex);
    }
  });

  it("place les couleurs sur le cercle : rouge en haut, blanc au centre", () => {
    expect(tslVersHex({ ...pointVersTeinte(0, -1), l: 1 })).toBe("#ff0000");
    expect(tslVersHex({ ...pointVersTeinte(0, 1), l: 1 })).toBe("#00ffff");
    expect(tslVersHex({ ...pointVersTeinte(0, 0), l: 1 })).toBe("#ffffff");
  });

  it("limite au bord du cercle et retrouve la position d'une couleur", () => {
    expect(pointVersTeinte(3, 0)).toEqual({ t: 90, s: 1 });
    const { x, y } = teinteVersPoint(pointVersTeinte(0.3, 0.4));
    expect(x).toBeCloseTo(0.3);
    expect(y).toBeCloseTo(0.4);
  });
});

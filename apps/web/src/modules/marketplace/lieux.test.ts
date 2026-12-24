import { describe, expect, it } from "vitest";
import { libelleDistance, paysPresents } from "./lieux";

describe("paysPresents", () => {
  it("regroupe les villes par pays et compte les restaurants", () => {
    const pays = paysPresents([
      { pays: "SN", ville: "Thiès", restaurants: 1 },
      { pays: "SN", ville: "Dakar", restaurants: 3 },
      { pays: "SN", ville: null, restaurants: 1 },
      { pays: "CI", ville: "Abidjan", restaurants: 2 },
    ]);
    expect(pays.map((p) => [p.libelle, p.restaurants])).toEqual([
      ["Côte d'Ivoire", 2],
      ["Sénégal", 5],
    ]);
    expect(pays[1]!.villes.map((v) => v.valeur)).toEqual(["Dakar", "Thiès"]);
  });
});

describe("libelleDistance", () => {
  it("distingue la distance exacte de la distance approchée", () => {
    expect(libelleDistance(null, true)).toBe("");
    expect(libelleDistance(2.5, true)).toBe("2,5 km");
    expect(libelleDistance(56.1, true)).toBe("56 km");
    expect(libelleDistance(0, true)).toBe("0 km");
    expect(libelleDistance(0, false)).toBe("");
    expect(libelleDistance(56.7, false)).toBe("environ 57 km");
  });
});

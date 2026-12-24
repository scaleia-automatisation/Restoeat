import { describe, expect, it } from "vitest";
import { detailRemise, pointsGagnes } from "./fidelite";

describe("points de fidélité", () => {
  it("donne 10 points par tranche entière", () => {
    expect(pointsGagnes(6499, "XOF")).toBe(0);
    expect(pointsGagnes(20000, "XOF")).toBe(30);
    expect(pointsGagnes(1000, "EUR")).toBe(10);
    expect(pointsGagnes(2999, "EUR")).toBe(20);
    expect(pointsGagnes(-5, "EUR")).toBe(0);
  });

  it("sépare le code promo et les points", () => {
    expect(
      detailRemise({
        remise: 8500,
        codePromo: "1234",
        pourcentage: 10,
        remisePoints: 6500,
        pointsUtilises: 100,
      }),
    ).toEqual([
      { libelle: "Code promo 1234 (-10 %)", montant: 2000 },
      { libelle: "100 points de fidélité", montant: 6500 },
    ]);
    expect(detailRemise({ remise: 500 })).toEqual([{ libelle: "Remise", montant: 500 }]);
    expect(detailRemise({ remise: 0 })).toEqual([]);
  });
});

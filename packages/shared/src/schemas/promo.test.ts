import { describe, expect, it } from "vitest";
import {
  champCarteFidelite,
  champCodePromo,
  etatCodePromo,
  libelleRemise,
  reductionPromo,
  schemaCodePromo,
} from "./promo";

const promo = { code: "0427", pourcentage: "10 %", debut: "2026-12-24", fin: "2026-12-31" };

describe("codes promo", () => {
  it("accepte 4 chiffres, un pourcentage et des dates", () => {
    expect(schemaCodePromo.parse(promo)).toEqual({ ...promo, pourcentage: 10 });
    expect(schemaCodePromo.safeParse({ ...promo, fin: promo.debut }).success).toBe(true);
  });
  it.each([
    { code: "123" },
    { code: "12a4" },
    { pourcentage: "0" },
    { pourcentage: "101" },
    { pourcentage: "" },
    { fin: "2026-12-23" },
    { debut: "" },
  ])("refuse %o", (erreur) => {
    expect(schemaCodePromo.safeParse({ ...promo, ...erreur }).success).toBe(false);
  });
  it("calcule la réduction, arrondie à l'unité", () => {
    expect(reductionPromo(5000, 10)).toBe(500);
    expect(reductionPromo(2505, 10)).toBe(251);
    expect(reductionPromo(999, 100)).toBe(999);
  });
  it("nomme la remise", () => {
    expect(libelleRemise("1234", 10)).toBe("Code promo 1234 (-10 %)");
    expect(libelleRemise(null)).toBe("Remise");
  });
  it("donne l'état du code au jour dit", () => {
    const code = { actif: true, debut: "2026-12-24", fin: "2026-12-31" };
    expect(etatCodePromo(code, "2026-12-23")).toBe("a_venir");
    expect(etatCodePromo(code, "2026-12-24")).toBe("valable");
    expect(etatCodePromo(code, "2026-12-31")).toBe("valable");
    expect(etatCodePromo(code, "2027-01-01")).toBe("expire");
    expect(etatCodePromo({ ...code, actif: false }, "2026-12-25")).toBe("desactive");
  });
});

describe("champs de la commande", () => {
  it("restent facultatifs", () => {
    expect(champCodePromo.parse(undefined)).toBe("");
    expect(champCarteFidelite.parse(" ")).toBe("");
  });
  it("vérifient le format", () => {
    expect(champCodePromo.safeParse("12").success).toBe(false);
    expect(champCarteFidelite.parse(" FID-0012 ")).toBe("FID-0012");
    expect(champCarteFidelite.safeParse("a!").success).toBe(false);
  });
});

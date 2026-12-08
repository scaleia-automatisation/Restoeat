import { describe, expect, it } from "vitest";
import { avancement, ETAPES_MISE_EN_SERVICE, type EtatMiseEnService } from "./etapes";

describe("mise en service", () => {
  it("compte dix étapes, dans l'ordre du cahier des charges", () => {
    expect(ETAPES_MISE_EN_SERVICE).toHaveLength(10);
    expect(ETAPES_MISE_EN_SERVICE[0].code).toBe("restaurant");
    expect(ETAPES_MISE_EN_SERVICE[9].code).toBe("mise_en_service");
  });

  it("compte les étapes faites ou passées", () => {
    const faites = Object.fromEntries(
      ETAPES_MISE_EN_SERVICE.map((e) => [e.code, false]),
    ) as EtatMiseEnService["faites"];
    const etat: EtatMiseEnService = {
      terminee_le: null,
      passees: ["imprimantes"],
      faites: { ...faites, restaurant: true, paiements: true },
    };
    expect(avancement(etat)).toBe(3);
  });
});

import { describe, expect, it } from "vitest";
import { dureeComptoir } from "./duree";

const maintenant = Date.parse("2026-12-24T15:00:00Z");
const ilYA = (minutes: number) =>
  dureeComptoir(new Date(maintenant - minutes * 60_000).toISOString(), maintenant);

describe("dureeComptoir", () => {
  it("écrit la durée au plus court", () => {
    expect([0, 12, 59, 60, 271].map((minutes) => ilYA(minutes).libelle)).toEqual([
      "0 min",
      "12 min",
      "59 min",
      "1h00",
      "4h31",
    ]);
  });

  it("est en retard au-delà de 20 minutes", () => {
    expect([19, 20, 21].map((minutes) => ilYA(minutes).enRetard)).toEqual([false, false, true]);
  });
});

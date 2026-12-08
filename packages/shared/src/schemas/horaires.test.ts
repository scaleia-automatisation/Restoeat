import { describe, expect, it } from "vitest";
import { schemaFermeture, schemaPlageHoraire, schemaRupture } from "./horaires";

const ID = "8f14e45f-ceea-4672-a5b5-0a6f5b8b0c11";

describe("horaires et ruptures", () => {
  it("valide une plage horaire, y compris après minuit", () => {
    expect(
      schemaPlageHoraire.safeParse({
        mode: "sur_place",
        jours: ["1", "2"],
        ouverture: "19:00",
        fermeture: "01:00",
      }).success,
    ).toBe(true);
    expect(
      schemaPlageHoraire.safeParse({
        mode: "sur_place",
        jours: [],
        ouverture: "11:00",
        fermeture: "15:00",
      }).success,
    ).toBe(false);
    expect(
      schemaPlageHoraire.safeParse({
        mode: "sur_place",
        jours: ["1"],
        ouverture: "25:00",
        fermeture: "15:00",
      }).success,
    ).toBe(false);
  });

  it("valide une fermeture", () => {
    expect(
      schemaFermeture.safeParse({
        type: "vacances",
        debut: "2026-08-01",
        fin: "2026-08-15",
        motif: "",
      }).success,
    ).toBe(true);
    expect(
      schemaFermeture.safeParse({
        type: "vacances",
        debut: "2026-08-15",
        fin: "2026-08-01",
        motif: "",
      }).success,
    ).toBe(false);
  });

  it("exige les précisions de durée d'une rupture", () => {
    const base = { cible: `produit:${ID}`, motif: "Plus de stock", nombreJours: "", jusquA: "" };
    expect(schemaRupture.safeParse({ ...base, duree: "1h" }).success).toBe(true);
    expect(schemaRupture.safeParse({ ...base, duree: "jours" }).success).toBe(false);
    expect(schemaRupture.safeParse({ ...base, duree: "jours", nombreJours: "3" }).success).toBe(
      true,
    );
    expect(
      schemaRupture.safeParse({ ...base, duree: "personnalisee", jusquA: "2026-12-24T18:00" })
        .success,
    ).toBe(true);
    expect(schemaRupture.safeParse({ ...base, cible: "autre:x", duree: "1h" }).success).toBe(false);
  });
});

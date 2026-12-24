import { describe, expect, it } from "vitest";
import {
  completerHeure,
  libelleJours,
  schemaFermeture,
  schemaHorairesCategorie,
  schemaPlageHoraire,
  schemaRupture,
} from "./horaires";

const ID = "8f14e45f-ceea-4672-a5b5-0a6f5b8b0c11";

describe("horaires et ruptures", () => {
  it("complète une heure sur 24 h", () => {
    const attendu = {
      "9": "09:00",
      "12": "12:00",
      "930": "09:30",
      "1430": "14:30",
      "14h": "14:00",
      "9h30": "09:30",
      "12:00": "12:00",
      "24h00": "00:00",
      "25": "25",
      "1275": "1275",
      midi: "midi",
      "": "",
    };
    for (const [saisie, heure] of Object.entries(attendu)) {
      expect(completerHeure(saisie)).toBe(heure);
    }
  });

  it("valide les créneaux d'une catégorie", () => {
    const creneau = { jours: [6, 1, 1], debut: "12", fin: "14h" };
    expect(schemaHorairesCategorie.parse([creneau])).toEqual([
      { jours: [1, 6], debut: "12:00", fin: "14:00" },
    ]);
    expect(schemaHorairesCategorie.safeParse([]).success).toBe(true);
    expect(schemaHorairesCategorie.safeParse([{ ...creneau, jours: [] }]).success).toBe(false);
    expect(schemaHorairesCategorie.safeParse([{ ...creneau, fin: "12:00" }]).success).toBe(false);
    // Toute la journée.
    expect(
      schemaHorairesCategorie.safeParse([{ ...creneau, debut: "00:00", fin: "24:00" }]).success,
    ).toBe(true);
  });

  it("résume les jours", () => {
    expect(libelleJours([1, 2, 3, 4, 5, 6])).toBe("Du lundi au samedi");
    expect(libelleJours([7, 6])).toBe("Samedi, dimanche");
    expect(libelleJours([3, 1, 5])).toBe("Lundi, mercredi, vendredi");
    expect(libelleJours([1, 2, 3, 4, 5, 6, 7])).toBe("Tous les jours");
  });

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

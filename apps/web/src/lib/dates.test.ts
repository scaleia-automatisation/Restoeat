import { describe, expect, it } from "vitest";
import {
  bornesJournee,
  decalerJour,
  dureeRestante,
  formaterDateHeure,
  formaterHeure,
  jourLocal,
  journeeDeService,
  libelleJour,
  quartsDuJour,
  versInstant,
} from "./dates";

describe("dates", () => {
  it("propose les quarts d'heure d'un jour, à partir de 15 minutes", () => {
    const maintenant = Date.parse("2026-12-24T22:01:00Z");
    // À Douala (UTC+1), il est 23 h 01.
    expect(quartsDuJour("2026-12-24", "Africa/Douala", 7, maintenant)).toEqual([
      "2026-12-24T22:30:00.000Z",
      "2026-12-24T22:45:00.000Z",
    ]);
    const demain = quartsDuJour("2026-12-25", "Africa/Douala", 7, maintenant);
    expect(demain).toHaveLength(96);
    expect(demain[0]).toBe("2026-12-24T23:00:00.000Z");
    // Dernier jour possible : jamais au-delà du délai du restaurant.
    expect(quartsDuJour("2026-12-31", "Africa/Dakar", 7, maintenant).at(-1)).toBe(
      "2026-12-31T22:00:00.000Z",
    );
    expect(quartsDuJour("2026-12-24", "Africa/Dakar", 0, maintenant)).toHaveLength(6);
  });

  it("nomme les jours", () => {
    const maintenant = Date.parse("2026-12-24T23:30:00Z");
    expect(jourLocal("Africa/Dakar", maintenant)).toBe("2026-12-24");
    expect(jourLocal("Africa/Douala", maintenant)).toBe("2026-12-25");
    expect(libelleJour("2026-12-24", "2026-12-24")).toBe("Aujourd'hui");
    expect(libelleJour("2026-12-25", "2026-12-24")).toBe("Demain");
    expect(libelleJour("2026-12-26", "2026-12-24")).toBe("sam. 26 déc.");
  });

  it("affiche l'heure dans le fuseau du restaurant", () => {
    const iso = "2026-12-08T13:05:00Z";
    expect(formaterHeure(iso, "Africa/Dakar")).toBe("13:05");
    expect(formaterHeure(iso, "Africa/Douala")).toBe("14:05");
    expect(formaterDateHeure(iso, "Africa/Dakar")).toContain("2026");
  });
});

describe("saisie dans le fuseau du restaurant", () => {
  it("convertit une heure locale en instant UTC", () => {
    expect(versInstant("2026-12-24T18:30", "Africa/Dakar")).toBe("2026-12-24T18:30:00.000Z");
    expect(versInstant("2026-12-24T18:30", "Africa/Douala")).toBe("2026-12-24T17:30:00.000Z");
    expect(versInstant("2026-07-01T12:00", "Europe/Paris")).toBe("2026-07-01T10:00:00.000Z");
    expect(versInstant("pas une date", "Africa/Dakar")).toBeNull();
  });

  it("affiche une durée restante lisible", () => {
    const maintenant = Date.parse("2026-12-08T10:00:00Z");
    expect(dureeRestante("2026-12-08T10:45:00Z", maintenant)).toBe("45 min");
    expect(dureeRestante("2026-12-08T12:10:00Z", maintenant)).toBe("2 h 10");
    expect(dureeRestante("2026-12-11T10:00:00Z", maintenant)).toBe("3 j");
  });
});

describe("journées de service", () => {
  it("bornes d'une journée qui commence à 4 h à Dakar", () => {
    expect(bornesJournee("2026-12-08", "04:00:00", "Africa/Dakar")).toEqual({
      debut: "2026-12-08T04:00:00.000Z",
      fin: "2026-12-09T04:00:00.000Z",
    });
  });

  it("rattache un instant à sa journée de service", () => {
    const journee = (iso: string, debut = "04:00") => journeeDeService(iso, debut, "Africa/Douala");
    // Douala est à UTC+1 : la journée va de 03:00Z à 03:00Z.
    expect(journee("2026-12-09T02:59:59Z")).toBe("2026-12-08");
    expect(journee("2026-12-09T03:00:00Z")).toBe("2026-12-09");
    expect(journee("2026-12-08T23:30:00Z", "00:00")).toBe("2026-12-09");
  });

  it("décale une date", () => {
    expect(decalerJour("2026-03-01", -1)).toBe("2026-02-28");
  });
});

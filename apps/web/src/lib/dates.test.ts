import { describe, expect, it } from "vitest";
import {
  bornesJournee,
  decalerJour,
  dureeRestante,
  formaterDateHeure,
  formaterHeure,
  prochainsQuarts,
  versInstant,
} from "./dates";

describe("dates", () => {
  it("propose les quarts d'heure suivants, jamais avant 15 minutes", () => {
    const quarts = prochainsQuarts(Date.parse("2026-12-24T19:01:00Z"), 3);
    expect(quarts).toEqual([
      "2026-12-24T19:30:00.000Z",
      "2026-12-24T19:45:00.000Z",
      "2026-12-24T20:00:00.000Z",
    ]);
    expect(prochainsQuarts(Date.parse("2026-12-24T19:00:00Z"))[0]).toBe("2026-12-24T19:15:00.000Z");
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

  it("décale une date", () => {
    expect(decalerJour("2026-03-01", -1)).toBe("2026-02-28");
  });
});

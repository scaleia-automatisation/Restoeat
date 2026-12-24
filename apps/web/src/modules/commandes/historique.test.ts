import { describe, expect, it } from "vitest";
import { jourProche, libelleTranche, periodeHistorique } from "./historique";

describe("periodeHistorique", () => {
  const jeudi = "2026-12-24";

  it("montre aujourd'hui par défaut, sans jour suivant", () => {
    expect(periodeHistorique({}, jeudi)).toMatchObject({
      vue: "jour",
      debut: jeudi,
      fin: jeudi,
      libelle: "Aujourd'hui, jeudi 24 décembre 2026",
      precedente: "jour=2026-12-23",
      suivante: null,
    });
    expect(periodeHistorique({ jour: "2027-01-01" }, jeudi).debut).toBe(jeudi);
    expect(periodeHistorique({ jour: "2026-02-31" }, jeudi).debut).toBe(jeudi);
  });

  it("va d'un jour à l'autre", () => {
    expect(periodeHistorique({ jour: "2026-12-22" }, jeudi)).toMatchObject({
      libelle: "Avant-hier, mardi 22 décembre 2026",
      suivante: "jour=2026-12-23",
    });
  });

  it("calcule la semaine du lundi au dimanche", () => {
    expect(periodeHistorique({ vue: "semaine" }, jeudi)).toMatchObject({
      debut: "2026-12-21",
      fin: jeudi,
      precedente: "vue=semaine&jour=2026-12-14",
      suivante: null,
    });
    expect(periodeHistorique({ vue: "semaine", jour: "2026-12-20" }, jeudi)).toMatchObject({
      debut: "2026-12-14",
      fin: "2026-12-20",
      suivante: "vue=semaine&jour=2026-12-21",
    });
  });

  it("calcule le mois, février et décembre compris", () => {
    expect(periodeHistorique({ vue: "mois", jour: "2026-02-10" }, jeudi)).toMatchObject({
      debut: "2026-02-01",
      fin: "2026-02-28",
      libelle: "février 2026",
      precedente: "vue=mois&jour=2026-01-31",
      suivante: "vue=mois&jour=2026-03-01",
    });
    expect(periodeHistorique({ vue: "mois" }, jeudi)).toMatchObject({
      debut: "2026-12-01",
      fin: jeudi,
      suivante: null,
    });
    expect(periodeHistorique({ vue: "mois", jour: "2026-12-05" }, "2027-01-02").fin).toBe(
      "2026-12-31",
    );
  });

  it("va d'une date à une autre, remet dans l'ordre et limite la durée", () => {
    expect(
      periodeHistorique({ vue: "dates", du: "2026-12-10", au: "2026-12-01" }, jeudi),
    ).toMatchObject({ debut: "2026-12-01", fin: "2026-12-10", raccourcie: false });
    expect(periodeHistorique({ vue: "dates", du: "2026-12-10" }, jeudi)).toMatchObject({
      debut: "2026-12-10",
      fin: "2026-12-10",
    });
    expect(
      periodeHistorique({ vue: "dates", du: "2020-01-01", au: "2026-12-10" }, jeudi),
    ).toMatchObject({ debut: "2025-11-05", raccourcie: true });
    expect(periodeHistorique({ vue: "dates" }, jeudi).vue).toBe("jour");
  });
});

describe("libellés", () => {
  it("nomme les jours proches et la tranche de 2 heures", () => {
    expect(jourProche("2026-12-23", "2026-12-24")).toBe("Hier");
    expect(jourProche("2026-12-20", "2026-12-24")).toBeNull();
    expect(libelleTranche(12)).toBe("12h–14h");
    expect(libelleTranche(23)).toBe("23h–1h");
  });
});

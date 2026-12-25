import { describe, expect, it } from "vitest";
import {
  libelleMinutes,
  optionsArticlesMax,
  optionsDelai,
  optionsNombre,
  optionsTemps,
} from "./options-nombre";

const valeurs = (options: { valeur: string }[]) => options.map((option) => option.valeur);

describe("listes déroulantes de nombres", () => {
  it("propose un temps de préparation de 5 à 30 minutes par tranche de 5", () => {
    expect(valeurs(optionsTemps())).toEqual(["5", "10", "15", "20", "25", "30"]);
    expect(optionsTemps()[0]).toEqual({ valeur: "5", libelle: "5 min" });
  });

  it("garde une valeur déjà réglée hors de la liste, à sa place", () => {
    expect(valeurs(optionsTemps(12))).toEqual(["5", "10", "12", "15", "20", "25", "30"]);
    expect(valeurs(optionsTemps("45")).at(-1)).toBe("45");
    expect(valeurs(optionsTemps(0))[0]).toBe("0");
    expect(valeurs(optionsNombre([1, 5], String, "2,5"))).toEqual(["1", "2,5", "5"]);
  });

  it("n'ajoute rien pour une valeur vide, invalide ou déjà proposée", () => {
    expect(optionsTemps(null, "", undefined, 15, "15", "abc")).toHaveLength(6);
  });

  it("écrit les durées et les cas particuliers en clair", () => {
    expect([45, 60, 90, 125].map(libelleMinutes)).toEqual(["45 min", "1 h", "1 h 30", "2 h 05"]);
    expect(optionsDelai()[0]).toEqual({ valeur: "0", libelle: "Aucun" });
    expect(optionsArticlesMax()[0]).toEqual({ valeur: "", libelle: "Sans limite" });
  });
});

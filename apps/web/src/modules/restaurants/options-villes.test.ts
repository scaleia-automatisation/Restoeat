import { describe, expect, it } from "vitest";
import { optionsVilles } from "./options-villes";

describe("optionsVilles", () => {
  const valeurs = (...args: Parameters<typeof optionsVilles>) =>
    optionsVilles(...args).map((option) => option.valeur);

  it("propose les villes du pays, précédées d'un choix vide", () => {
    expect(valeurs(["Dakar", "Thiès"], "SN")).toEqual(["", "Dakar", "Thiès"]);
    expect(optionsVilles(undefined, "")[0]!.libelle).toBe("Choisissez d'abord un pays");
  });
  it("garde une ville déjà enregistrée hors liste, sans doubler une ville de la liste", () => {
    expect(valeurs(["Dakar"], "SN", "Keur Massar")).toEqual(["", "Keur Massar", "Dakar"]);
    expect(valeurs(["Dakar"], "SN", "Dakar")).toEqual(["", "Dakar"]);
  });
});

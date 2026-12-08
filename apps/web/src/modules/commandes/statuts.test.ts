import { describe, expect, it } from "vitest";
import { actionsStatut } from "./statuts";

describe("actionsStatut", () => {
  it("propose l'étape suivante puis la fin selon le mode", () => {
    expect(actionsStatut("nouvelle", "sur_place").map((action) => action.statut)).toEqual([
      "en_preparation",
      "servie",
    ]);
    expect(actionsStatut("prete", "emporter").map((action) => action.statut)).toEqual([
      "recuperee",
    ]);
  });

  it("ne propose rien pour une commande terminée", () => {
    expect(actionsStatut("annulee", "sur_place")).toEqual([]);
    expect(actionsStatut("servie", "sur_place")).toEqual([]);
  });
});

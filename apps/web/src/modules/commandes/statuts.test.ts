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

  it("fait accepter une commande en ligne ou par QR code en attente (R17.8)", () => {
    expect(actionsStatut("en_attente", "click_collect", "marketplace")).toEqual([
      { statut: "nouvelle", libelle: "Accepter la commande" },
    ]);
    expect(actionsStatut("en_attente", "sur_place", "qr_code")[0]?.libelle).toBe(
      "Accepter la commande",
    );
    expect(actionsStatut("en_attente", "sur_place", "caisse")[0]?.libelle).toBe(
      "Envoyer en préparation",
    );
  });
});

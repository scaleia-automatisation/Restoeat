import { describe, expect, it } from "vitest";
import { actionsStatut, resteAEncaisser, totalCommandes } from "./statuts";

describe("resteAEncaisser", () => {
  it("propose l'encaissement tant que la commande n'est pas soldée, même servie", () => {
    expect(resteAEncaisser({ statut: "nouvelle", statutPaiement: "non_payee" })).toBe(true);
    expect(resteAEncaisser({ statut: "servie", statutPaiement: "partiellement_payee" })).toBe(true);
  });

  it("ne le propose plus une fois payée, remboursée ou annulée", () => {
    expect(resteAEncaisser({ statut: "nouvelle", statutPaiement: "payee" })).toBe(false);
    expect(resteAEncaisser({ statut: "servie", statutPaiement: "remboursee" })).toBe(false);
    expect(resteAEncaisser({ statut: "annulee", statutPaiement: "non_payee" })).toBe(false);
  });
});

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

describe("totalCommandes", () => {
  it("additionne les commandes sauf les annulées", () => {
    expect(
      totalCommandes([
        { statut: "nouvelle", total: 4000 },
        { statut: "servie", total: 4500 },
        { statut: "annulee", total: 8500 },
      ]),
    ).toBe(8500);
    expect(totalCommandes([])).toBe(0);
  });
});

import { describe, expect, it } from "vitest";
import { paiementsParCommande, type EncaissementLu } from "./paiements";

const encaisse = (
  commande: string,
  id: string,
  heure: string,
  montant: number,
  annule: string | null = null,
): EncaissementLu => ({
  commande_id: commande,
  montant,
  encaissements: {
    id,
    montant_recu: null,
    rendu: null,
    annule_encaissement_id: annule,
    enregistre_le: `2026-12-24T${heure}:00Z`,
    moyens_paiement: { libelle: "Wave" },
    utilisateurs: null,
  },
});

describe("paiementsParCommande", () => {
  it("un seul paiement complet n'est ni un acompte ni un solde", () => {
    const { c1 } = paiementsParCommande([encaisse("c1", "e1", "12:00", 3000)], [], new Set(["c1"]));
    expect(c1).toMatchObject([{ moyen: "Wave", montant: 3000, part: null, par: null }]);
  });

  it("plusieurs paiements : acomptes puis solde, dans l'ordre", () => {
    const lignes = [encaisse("c1", "e2", "13:00", 2000), encaisse("c1", "e1", "12:00", 1000)];
    const parts = (soldees: string[]) =>
      paiementsParCommande(lignes, [], new Set(soldees)).c1!.map((p) => [p.montant, p.part]);
    expect(parts(["c1"])).toEqual([
      [1000, "acompte"],
      [2000, "solde"],
    ]);
    expect(parts([])).toEqual([
      [1000, "acompte"],
      [2000, "acompte"],
    ]);
  });

  it("un encaissement annulé disparaît, le remboursement reste à la fin", () => {
    const { c1 } = paiementsParCommande(
      [
        encaisse("c1", "e1", "12:00", 3000),
        encaisse("c1", "e2", "12:05", -3000, "e1"),
        encaisse("c1", "e3", "12:06", 3000),
      ],
      [
        {
          id: "r1",
          commande_id: "c1",
          montant: 500,
          le: "2026-12-24T12:10:00Z",
          moyens_paiement: { libelle: "Espèces" },
          utilisateurs: { prenom: "Awa" },
        },
      ],
      new Set(["c1"]),
    );
    expect(c1!.map((p) => [p.id, p.part])).toEqual([
      ["e3", null],
      ["r1", "remboursement"],
    ]);
  });
});

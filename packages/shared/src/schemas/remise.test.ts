import { describe, expect, it } from "vitest";
import { detailRemise } from "./fidelite";
import {
  choixRemisePourBase,
  montantRemise,
  schemaChoixRemise,
  schemaProfilRemise,
} from "./remise";

const id = "3f2b8c1e-5a77-4c0e-9d1a-0b6f4b2f7a10";

describe("remises (R9.21)", () => {
  it("calcule un pourcentage ou un montant, sans dépasser le prix", () => {
    expect(montantRemise(3333, "pourcentage", 15)).toBe(500);
    expect(montantRemise(10000, "montant", 3000)).toBe(3000);
    expect(montantRemise(2000, "montant", 3000)).toBe(2000);
  });

  it("n'accepte que 5, 10, 15 ou 20 %, avec un motif", () => {
    expect(schemaChoixRemise.safeParse({ pourcentage: 15, motifId: id }).success).toBe(true);
    expect(schemaChoixRemise.safeParse({ pourcentage: 50, motifId: id }).success).toBe(false);
    expect(schemaChoixRemise.safeParse({ pourcentage: 10 }).success).toBe(false);
    expect(choixRemisePourBase({ profilId: id })).toEqual({ profil_id: id, employe_id: null });
  });

  it("lit le réglage d'un profil", () => {
    const lire = (type: string, valeur: string) =>
      schemaProfilRemise("XOF").safeParse({ nom: "Famille", type, valeur }).data?.valeur;
    expect(lire("pourcentage", "20 %")).toBe(20);
    expect(lire("pourcentage", "")).toBe(0);
    expect(lire("pourcentage", "101")).toBeUndefined();
    expect(lire("pourcentage", "12,5")).toBeUndefined();
    expect(lire("montant", "3 000")).toBe(3000);
    expect(lire("montant", "abc")).toBeUndefined();
  });

  it("montre le libellé de la remise, puis les points", () => {
    expect(
      detailRemise({
        remise: 8500,
        remiseLibelle: "Remise Famille (-20 %)",
        remisePoints: 6500,
        pointsUtilises: 100,
      }),
    ).toEqual([
      { libelle: "Remise Famille (-20 %)", montant: 2000 },
      { libelle: "100 points de fidélité", montant: 6500 },
    ]);
  });
});

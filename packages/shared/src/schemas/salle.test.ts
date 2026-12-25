import { describe, expect, it } from "vitest";
import {
  schemaChevalets,
  schemaModeCommande,
  schemaQuartiersLivraison,
  schemaTable,
} from "./salle";

describe("schemaModeCommande", () => {
  it("convertit les montants en unités mineures", () => {
    const resultat = schemaModeCommande("EUR").parse({
      actif: true,
      delaiMinimum: "20",
      fraisLivraison: "2,50",
      minimumCommande: "",
      rayonKm: "3,5",
    });
    expect(resultat).toEqual({
      actif: true,
      delaiMinimum: 20,
      fraisLivraison: 250,
      minimumCommande: 0,
      rayonKm: 3.5,
      modalitesRemise: "",
    });
  });

  it("refuse un délai trop long ou des frais négatifs", () => {
    const resultat = schemaModeCommande("XOF").safeParse({
      actif: true,
      delaiMinimum: "2000",
      fraisLivraison: "-5",
      minimumCommande: "",
    });
    expect(resultat.success).toBe(false);
    expect(resultat.error?.issues.map((issue) => issue.path[0])).toEqual([
      "delaiMinimum",
      "fraisLivraison",
    ]);
  });
});

describe("schemaQuartiersLivraison", () => {
  const id = "6f1b3c2e-1d2a-4b5c-8d9e-0f1a2b3c4d5e";
  const lire = (quartiers: unknown) =>
    schemaQuartiersLivraison("XOF").safeParse(JSON.stringify(quartiers));

  it("garde l'identifiant ou le nom, avec le prix", () => {
    expect(
      lire([
        { id, nom: "Plateau", prix: "1 000" },
        { nom: " Cité Test ", prix: "0" },
      ]).data,
    ).toEqual([
      { id, prix: 1000 },
      { nom: "Cité Test", prix: 0 },
    ]);
  });

  it("demande un prix pour chaque quartier", () => {
    const resultat = lire([{ id, nom: "Plateau", prix: "" }]);
    expect(resultat.error?.issues[0]?.message).toContain("« Plateau »");
    expect(schemaQuartiersLivraison("XOF").safeParse("oups").success).toBe(false);
  });
});

describe("schemaTable", () => {
  it("met 4 places par défaut", () => {
    expect(schemaTable.parse({ nom: "T1", places: "", zone: "" })).toEqual({
      nom: "T1",
      places: 4,
      zone: "",
    });
  });
});

describe("schemaChevalets", () => {
  it("accepte une plage de numéros", () => {
    expect(schemaChevalets.parse({ de: "1", a: "20" })).toEqual({ de: 1, a: 20 });
  });

  it("refuse une plage inversée ou trop grande", () => {
    expect(schemaChevalets.safeParse({ de: "10", a: "2" }).success).toBe(false);
    expect(schemaChevalets.safeParse({ de: "1", a: "150" }).success).toBe(false);
  });
});

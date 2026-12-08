import { describe, expect, it } from "vitest";
import { schemaChevalets, schemaModeCommande, schemaTable } from "./salle";

describe("schemaModeCommande", () => {
  it("convertit les montants en unités mineures", () => {
    const resultat = schemaModeCommande("EUR").parse({
      actif: true,
      delaiMinimum: "20",
      fraisLivraison: "2,50",
      minimumCommande: "",
      zoneLivraison: " Lyon 3e ",
      rayonKm: "3,5",
    });
    expect(resultat).toEqual({
      actif: true,
      delaiMinimum: 20,
      fraisLivraison: 250,
      minimumCommande: 0,
      zoneLivraison: "Lyon 3e",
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
      zoneLivraison: "",
    });
    expect(resultat.success).toBe(false);
    expect(resultat.error?.issues.map((issue) => issue.path[0])).toEqual([
      "delaiMinimum",
      "fraisLivraison",
    ]);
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

import { describe, expect, it } from "vitest";
import {
  analyserTaux,
  formaterTaux,
  schemaCategorie,
  schemaProduit,
  tvaProposee,
} from "./catalogue";

const base = {
  nom: "Thiéboudienne",
  description: "",
  composition: "",
  categorieId: "",
  prix: "3 500",
  tvaSurPlace: "18",
  tvaEmporter: "18",
  tempsPreparation: "",
  allergenes: "poisson, arachide",
  actif: "on",
};

describe("catalogue", () => {
  it("lit les taux de TVA à deux décimales", () => {
    expect(analyserTaux("18")).toBe(1800);
    expect(analyserTaux("19,25")).toBe(1925);
    expect(analyserTaux("5.5 %")).toBe(550);
    expect(analyserTaux("101")).toBeNull();
    expect(analyserTaux("abc")).toBeNull();
    expect(formaterTaux(1925)).toBe("19,25");
    expect(formaterTaux(550)).toBe("5,5");
    expect(formaterTaux(1800)).toBe("18");
  });

  it("propose un taux par pays et 0 si le pays est inconnu", () => {
    expect(tvaProposee("cm")).toBe(1925);
    expect(tvaProposee("ZZ")).toBe(0);
  });

  it("convertit le prix dans la devise du restaurant", () => {
    const produit = schemaProduit("XOF").parse(base);
    expect(produit.prix).toBe(3500);
    expect(produit.categorieId).toBeNull();
    expect(produit.composition).toBeNull();
    expect(produit.allergenes).toEqual(["poissons", "arachides"]);
    expect(produit.actif).toBe(true);
    expect(produit.miseEnLigne).toBeUndefined();
    expect(schemaProduit("XOF").parse({ ...base, miseEnLigne: "oui" }).miseEnLigne).toBe("oui");
    expect(schemaProduit("EUR").parse({ ...base, prix: "12,50" }).prix).toBe(1250);
  });

  it("refuse un prix invalide ou négatif et accepte 0", () => {
    expect(schemaProduit("XOF").safeParse({ ...base, prix: "12,5" }).success).toBe(false);
    expect(schemaProduit("XOF").safeParse({ ...base, prix: "-5" }).success).toBe(false);
    expect(schemaProduit("XOF").parse({ ...base, prix: "0" }).prix).toBe(0);
  });

  it("valide une catégorie", () => {
    expect(
      schemaCategorie.parse({ nom: " Grillades ", description: "", tempsPreparation: "15" }),
    ).toEqual({
      nom: "Grillades",
      description: null,
      tempsPreparation: 15,
      actif: false,
    });
    expect(
      schemaCategorie.safeParse({ nom: "", description: "", tempsPreparation: "" }).success,
    ).toBe(false);
  });
});

import { schemaChoix, schemaEtape, schemaLigneEtape } from "./catalogue";

describe("étapes et choix", () => {
  it("vérifie le minimum et le maximum", () => {
    const base = {
      titre: "Sauces",
      description: "",
      type: "supplements",
      choixMin: "",
      choixMax: "",
    };
    expect(schemaEtape.parse(base)).toMatchObject({
      choixMin: null,
      choixMax: null,
      obligatoire: false,
    });
    expect(schemaEtape.safeParse({ ...base, choixMin: "3", choixMax: "2" }).success).toBe(false);
    expect(schemaEtape.safeParse({ ...base, choixMax: "0" }).success).toBe(false);
  });

  it("lit le supplément d'un choix, gratuit par défaut", () => {
    const choix = schemaChoix("XOF").parse({
      nom: "Bacon",
      prixSupplement: "",
      quantiteMax: "3",
      produitLieId: "",
    });
    expect(choix).toEqual({ nom: "Bacon", prixSupplement: 0, quantiteMax: 3, produitLieId: null });
    expect(
      schemaChoix("XOF").safeParse({
        nom: "X",
        prixSupplement: "1",
        quantiteMax: "21",
        produitLieId: "",
      }).success,
    ).toBe(false);
  });
});

describe("schemaLigneEtape", () => {
  const ligne = {
    id: "3f2504e0-4f89-41d3-9a0c-0305e82c3301",
    prix: "200,00",
    quantite: "1",
    nombreSup: "3",
    prixSup: "500,00",
    quantiteSup: "2",
  };

  it("lit les prix avec deux décimales", () => {
    expect(schemaLigneEtape("XOF").parse(ligne)).toEqual({
      id: ligne.id,
      prix: 200,
      quantite: 1,
      nombreSup: 3,
      prixSup: 500,
      quantiteSup: 2,
    });
    expect(schemaLigneEtape("EUR").parse(ligne).prixSup).toBe(50000);
  });

  it("facture dès le premier quand Qté ajout sup est vide, à 0 ou à 1", () => {
    for (const quantiteSup of ["", "0", "1"]) {
      const lue = schemaLigneEtape("EUR").parse({ ...ligne, nombreSup: "0", quantiteSup });
      expect(lue.quantiteSup).toBe(1);
    }
    expect(schemaLigneEtape("EUR").parse({ ...ligne, nombreSup: "" }).nombreSup).toBe(0);
    expect(schemaLigneEtape("EUR").safeParse({ ...ligne, quantiteSup: "100" }).success).toBe(false);
  });

  it("refuse une quantité de supplément qui commence dans la quantité incluse", () => {
    expect(schemaLigneEtape("XOF").safeParse({ ...ligne, quantite: "3" }).success).toBe(false);
    expect(schemaLigneEtape("XOF").safeParse({ ...ligne, nombreSup: "19" }).success).toBe(true);
    expect(
      schemaLigneEtape("XOF").safeParse({ ...ligne, quantite: "5", nombreSup: "16" }).success,
    ).toBe(false);
  });
});

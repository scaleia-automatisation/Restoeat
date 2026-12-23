import { describe, expect, it } from "vitest";
import {
  deviseDuRestaurant,
  monnaieDeDevise,
  paysParCode,
  schemaCreationRestaurant,
  schemaInfosRestaurant,
} from "./restaurant";

describe("pays", () => {
  it("associe la bonne devise et le bon fuseau", () => {
    expect(paysParCode("SN")).toMatchObject({ devise: "XOF", fuseau: "Africa/Dakar" });
    expect(paysParCode("FR")).toBeUndefined();
    expect(paysParCode("CM")).toMatchObject({ devise: "XAF", fuseau: "Africa/Douala" });
    expect(paysParCode("US")).toBeUndefined();
  });
});

describe("monnaie", () => {
  it("le franc CFA suit le pays, l'euro est possible partout", () => {
    expect(deviseDuRestaurant("SN", "franc_cfa")).toBe("XOF");
    expect(deviseDuRestaurant("CM", "franc_cfa")).toBe("XAF");
    expect(deviseDuRestaurant("SN", "euro")).toBe("EUR");
    expect(monnaieDeDevise("XAF")).toBe("franc_cfa");
    expect(monnaieDeDevise("EUR")).toBe("euro");
    expect(deviseDuRestaurant("SN", "dirham")).toBe("MAD");
    expect(deviseDuRestaurant("MA", "franc_cfa")).toBe("XOF");
    expect(monnaieDeDevise("MAD")).toBe("dirham");
  });
  it("franc CFA par défaut à la création", () => {
    expect(schemaCreationRestaurant.parse({ nom: "Chez Awa", ville: "", pays: "SN" }).monnaie).toBe(
      "franc_cfa",
    );
  });
});

describe("schemaCreationRestaurant", () => {
  it("accepte l'essai en Essentiel ou en Premium (Premium par défaut) et refuse une autre formule", () => {
    const saisie = { nom: "Chez Awa", ville: "", pays: "SN" };
    expect(schemaCreationRestaurant.parse(saisie).formule).toBe("premium");
    expect(schemaCreationRestaurant.parse({ ...saisie, formule: "essentielle" }).formule).toBe(
      "essentielle",
    );
    expect(schemaCreationRestaurant.safeParse({ ...saisie, formule: "or" }).success).toBe(false);
  });
  it("accepte un restaurant valide", () => {
    expect(
      schemaCreationRestaurant.parse({ nom: " Chez Awa ", ville: "Dakar", pays: "SN" }).nom,
    ).toBe("Chez Awa");
  });
  it("refuse un pays non proposé et un nom trop court", () => {
    expect(schemaCreationRestaurant.safeParse({ nom: "A", ville: "", pays: "SN" }).success).toBe(
      false,
    );
    expect(
      schemaCreationRestaurant.safeParse({ nom: "Chez Awa", ville: "", pays: "US" }).success,
    ).toBe(false);
  });
});

describe("schemaInfosRestaurant", () => {
  const base = {
    nom: "Le Bistrot",
    raisonSociale: "",
    numeroEntreprise: "",
    numeroTva: "",
    adresse: "",
    codePostal: "",
    ville: "Lyon",
    telephone: "",
    emailContact: "",
    monnaie: "franc_cfa",
    fuseauHoraire: "Africa/Dakar",
    heureDebutJournee: "04:00",
  };
  it("transforme les champs vides en null", () => {
    const resultat = schemaInfosRestaurant.parse(base);
    expect(resultat.adresse).toBeNull();
    expect(resultat.emailContact).toBeNull();
    expect(resultat.ville).toBe("Lyon");
  });
  it("accepte un fuseau proposé, pas un autre", () => {
    const avec = (fuseauHoraire: string) =>
      schemaInfosRestaurant.safeParse({ ...base, fuseauHoraire }).success;
    expect(avec("Europe/Paris")).toBe(true);
    expect(avec("Lune/Mer")).toBe(false);
  });
  it("valide l'e-mail et l'heure", () => {
    expect(schemaInfosRestaurant.safeParse({ ...base, emailContact: "faux" }).success).toBe(false);
    expect(schemaInfosRestaurant.safeParse({ ...base, heureDebutJournee: "25:00" }).success).toBe(
      false,
    );
    expect(
      schemaInfosRestaurant.parse({ ...base, emailContact: "Contact@Bistrot.FR" }).emailContact,
    ).toBe("contact@bistrot.fr");
  });
});

import { describe, expect, it } from "vitest";
import { paysParCode, schemaCreationRestaurant, schemaInfosRestaurant } from "./restaurant";

describe("pays", () => {
  it("associe la bonne devise et le bon fuseau", () => {
    expect(paysParCode("SN")).toMatchObject({ devise: "XOF", fuseau: "Africa/Dakar" });
    expect(paysParCode("FR")).toMatchObject({ devise: "EUR", fuseau: "Europe/Paris" });
    expect(paysParCode("US")).toBeUndefined();
  });
});

describe("schemaCreationRestaurant", () => {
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
    heureDebutJournee: "04:00",
  };
  it("transforme les champs vides en null", () => {
    const resultat = schemaInfosRestaurant.parse(base);
    expect(resultat.adresse).toBeNull();
    expect(resultat.emailContact).toBeNull();
    expect(resultat.ville).toBe("Lyon");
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

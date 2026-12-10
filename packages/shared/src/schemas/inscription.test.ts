import { describe, expect, it } from "vitest";
import {
  INDICATIFS_PAYS,
  schemaCodeInscription,
  schemaDemandeInscription,
  telephoneComplet,
} from "./inscription";

const valide = {
  prenom: " Awa ",
  nom: "Ndiaye",
  pays: "SN",
  telephone: "77 123 45 67",
  email: "Awa@Exemple.com",
  cgu: "on",
};

describe("inscription client", () => {
  it("met les indicatifs d'Afrique de l'Ouest et centrale en tête", () => {
    expect(INDICATIFS_PAYS.slice(0, 4).map((p) => p.indicatif)).toEqual([
      "+221",
      "+225",
      "+237",
      "+228",
    ]);
  });

  it("accepte une demande complète et nettoie les valeurs", () => {
    const r = schemaDemandeInscription.parse(valide);
    expect(r.prenom).toBe("Awa");
    expect(r.email).toBe("awa@exemple.com");
  });

  it("exige le téléphone, un pays connu et les CGU", () => {
    expect(schemaDemandeInscription.safeParse({ ...valide, telephone: "" }).success).toBe(false);
    expect(schemaDemandeInscription.safeParse({ ...valide, telephone: "12ab" }).success).toBe(
      false,
    );
    expect(schemaDemandeInscription.safeParse({ ...valide, telephone: "123" }).success).toBe(false);
    expect(schemaDemandeInscription.safeParse({ ...valide, pays: "XX" }).success).toBe(false);
    expect(schemaDemandeInscription.safeParse({ ...valide, cgu: undefined }).success).toBe(false);
  });

  it("compose le numéro complet avec l'indicatif", () => {
    expect(telephoneComplet("SN", " 77  123 45 67")).toBe("+221 77 123 45 67");
    expect(telephoneComplet("CI", "07 07 12 34 56")).toBe("+225 07 07 12 34 56");
    expect(telephoneComplet("FR", "06 12 34 56 78")).toBe("+33 06 12 34 56 78");
  });

  it("valide un code à 6 chiffres", () => {
    expect(schemaCodeInscription.safeParse({ code: " 123456 " }).success).toBe(true);
    expect(schemaCodeInscription.safeParse({ code: "12345" }).success).toBe(false);
  });
});

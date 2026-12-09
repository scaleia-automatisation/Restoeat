import { describe, expect, it } from "vitest";
import {
  adresseContact,
  adresseEmail,
  DOMAINE_EMAIL_PAR_DEFAUT,
  normaliserDomaineEmail,
  schemaMessageContact,
  SUJETS_CONTACT,
} from "./emails";

describe("adresses e-mail", () => {
  it("construit les adresses sur le domaine par défaut", () => {
    expect(adresseEmail("bonjour")).toBe(`bonjour@${DOMAINE_EMAIL_PAR_DEFAUT}`);
    expect(adresseEmail("commande", "Exemple.SN")).toBe("commande@exemple.sn");
  });

  it("ignore un domaine invalide", () => {
    expect(normaliserDomaineEmail("pas un domaine")).toBe(DOMAINE_EMAIL_PAR_DEFAUT);
    expect(normaliserDomaineEmail(undefined)).toBe(DOMAINE_EMAIL_PAR_DEFAUT);
    expect(normaliserDomaineEmail(" @Exemple.com ")).toBe("exemple.com");
  });

  it("envoie chaque type de message à la bonne boîte", () => {
    const d = "exemple.com";
    expect(adresseContact("client", d)).toBe("bonjour@exemple.com");
    expect(adresseContact("restaurant", d)).toBe("restaurants@exemple.com");
    expect(adresseContact("candidature", d)).toBe("recrutement@exemple.com");
    expect(adresseContact("commande", d)).toBe("commande@exemple.com");
    expect(SUJETS_CONTACT).toHaveLength(4);
  });
});

describe("schemaMessageContact", () => {
  const base = {
    sujet: "client",
    nom: " Awa ",
    email: "Awa@Exemple.SN",
    message: "Bonjour, une question sur Restoeat.",
  };

  it("accepte un message complet et nettoie les champs", () => {
    const r = schemaMessageContact.safeParse(base);
    expect(r.success && r.data).toMatchObject({
      nom: "Awa",
      email: "awa@exemple.sn",
      telephone: "",
      commande: "",
      site: "",
    });
  });

  it("refuse un objet inconnu, un e-mail invalide ou un message trop court", () => {
    expect(schemaMessageContact.safeParse({ ...base, sujet: "autre" }).success).toBe(false);
    expect(schemaMessageContact.safeParse({ ...base, email: "awa" }).success).toBe(false);
    expect(schemaMessageContact.safeParse({ ...base, message: "court" }).success).toBe(false);
    expect(schemaMessageContact.safeParse({ ...base, telephone: "abc" }).success).toBe(false);
  });
});

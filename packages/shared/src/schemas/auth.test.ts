import { describe, expect, it } from "vitest";
import {
  cheminRedirectionSur,
  estEmail,
  schemaConnexion,
  schemaInscription,
  schemaMotDePasse,
  schemaProfil,
} from "./auth";

describe("schemaMotDePasse", () => {
  it("accepte un mot de passe solide", () => {
    expect(schemaMotDePasse.safeParse("Restoeat2026").success).toBe(true);
  });
  it("refuse un mot de passe trop court, sans chiffre ou sans lettre", () => {
    expect(schemaMotDePasse.safeParse("abc123").success).toBe(false);
    expect(schemaMotDePasse.safeParse("motdepasselong").success).toBe(false);
    expect(schemaMotDePasse.safeParse("12345678901").success).toBe(false);
  });
});

describe("schemaInscription", () => {
  const base = {
    prenom: " Awa ",
    nom: "Ndiaye",
    email: " Awa@Exemple.COM ",
    motDePasse: "Restoeat2026",
    confirmation: "Restoeat2026",
    cgu: "on",
  };
  it("exige l'acceptation des CGU", () => {
    expect(schemaInscription.safeParse({ ...base, cgu: undefined }).success).toBe(false);
  });
  it("nettoie les champs et met l'e-mail en minuscules", () => {
    const resultat = schemaInscription.parse(base);
    expect(resultat.prenom).toBe("Awa");
    expect(resultat.email).toBe("awa@exemple.com");
  });
  it("refuse deux mots de passe différents", () => {
    const resultat = schemaInscription.safeParse({ ...base, confirmation: "Autre2026xx" });
    expect(resultat.success).toBe(false);
    expect(resultat.error?.issues[0]?.path).toEqual(["confirmation"]);
  });
  it("refuse un e-mail invalide", () => {
    expect(schemaInscription.safeParse({ ...base, email: "pas-un-email" }).success).toBe(false);
  });
});

describe("schemaConnexion", () => {
  it("accepte un identifiant ou un e-mail", () => {
    expect(schemaConnexion.parse({ identifiant: " Caisse.01 ", motDePasse: "x" }).identifiant).toBe(
      "caisse.01",
    );
    expect(estEmail("a@b.fr")).toBe(true);
    expect(estEmail("caisse.01")).toBe(false);
  });
});

describe("schemaProfil", () => {
  it("transforme un téléphone vide en null", () => {
    expect(schemaProfil.parse({ prenom: "A", nom: "B", telephone: " " }).telephone).toBeNull();
  });
  it("refuse un téléphone avec des lettres", () => {
    expect(schemaProfil.safeParse({ prenom: "A", nom: "B", telephone: "abc" }).success).toBe(false);
  });
});

describe("cheminRedirectionSur", () => {
  it("garde un chemin interne", () => {
    expect(cheminRedirectionSur("/compte", "/")).toBe("/compte");
    expect(cheminRedirectionSur("/admin?onglet=1", "/")).toBe("/admin?onglet=1");
  });
  it("refuse les redirections vers un autre site", () => {
    expect(cheminRedirectionSur("//pirate.com", "/compte")).toBe("/compte");
    expect(cheminRedirectionSur("https://pirate.com", "/compte")).toBe("/compte");
    expect(cheminRedirectionSur("/\\pirate.com", "/compte")).toBe("/compte");
    expect(cheminRedirectionSur(undefined, "/compte")).toBe("/compte");
  });
});

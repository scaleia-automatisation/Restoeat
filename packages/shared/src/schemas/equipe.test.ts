import { describe, expect, it } from "vitest";
import {
  emailTechnique,
  schemaCodePin,
  schemaCompteIdentifiant,
  schemaIdentifiant,
  schemaInvitationEmploye,
  schemaPermissionsEmploye,
  schemaRolePersonnalise,
} from "./equipe";

const ROLE = "8f14e45f-ceea-4672-a5b5-0a6f5b8b0c11";

describe("équipe", () => {
  it("normalise l'adresse d'invitation", () => {
    const resultat = schemaInvitationEmploye.parse({ email: " Fatou@Exemple.SN ", roleId: ROLE });
    expect(resultat.email).toBe("fatou@exemple.sn");
  });

  it("accepte un identifiant simple et refuse les accents ou espaces", () => {
    expect(schemaIdentifiant.parse("Moussa.D")).toBe("moussa.d");
    expect(schemaIdentifiant.safeParse("élodie").success).toBe(false);
    expect(schemaIdentifiant.safeParse("ab").success).toBe(false);
    expect(schemaIdentifiant.safeParse("jean pierre").success).toBe(false);
  });

  it("construit une adresse technique stable", () => {
    expect(emailTechnique("Caisse1")).toBe("caisse1@employes.restoeat.local");
  });

  it("exige un mot de passe solide pour un compte par identifiant", () => {
    const base = { prenom: "Awa", nom: "", identifiant: "awa", roleId: ROLE };
    expect(schemaCompteIdentifiant.safeParse({ ...base, motDePasse: "court" }).success).toBe(false);
    expect(schemaCompteIdentifiant.safeParse({ ...base, motDePasse: "Caisse2026ok" }).success).toBe(
      true,
    );
  });

  it("valide le code PIN", () => {
    expect(schemaCodePin.safeParse({ codePin: "1234" }).success).toBe(true);
    expect(schemaCodePin.safeParse({ codePin: "123" }).success).toBe(false);
    expect(schemaCodePin.safeParse({ codePin: "12a4" }).success).toBe(false);
  });

  it("refuse une permission inconnue dans un rôle personnalisé", () => {
    expect(
      schemaRolePersonnalise.safeParse({ nom: "Plongeur", permissions: ["catalogue.rupture"] })
        .success,
    ).toBe(true);
    expect(
      schemaRolePersonnalise.safeParse({ nom: "Plongeur", permissions: ["tout"] }).success,
    ).toBe(false);
  });

  it("sépare les permissions cochées et décochées, sans dépasser celles affichées", () => {
    expect(
      schemaPermissionsEmploye.parse({
        affichees: ["commandes.creer", "caisse.cloturer"],
        permissions: ["commandes.creer", "abonnement.gerer"],
      }),
    ).toEqual({ cochees: ["commandes.creer"], decochees: ["caisse.cloturer"] });
    expect(
      schemaPermissionsEmploye.safeParse({ affichees: ["tout"], permissions: [] }).success,
    ).toBe(false);
  });
});

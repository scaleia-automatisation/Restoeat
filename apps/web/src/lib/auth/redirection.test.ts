import { describe, expect, it } from "vitest";
import { redirectionConnexionInachevee } from "./redirection";

describe("connexion inachevée (code de double authentification non saisi)", () => {
  it("renvoie l'espace restaurant vers la page de connexion", () => {
    expect(redirectionConnexionInachevee("/app")).toBe("/connexion?suivant=%2Fapp");
    expect(redirectionConnexionInachevee("/app/chez-awa")).toBe(
      "/connexion?suivant=%2Fapp%2Fchez-awa",
    );
    expect(redirectionConnexionInachevee("/compte")).toBe("/connexion?suivant=%2Fcompte");
  });

  it("garde la saisie du code pour l'administration", () => {
    expect(redirectionConnexionInachevee("/admin")).toBe(
      "/connexion/double-authentification?suivant=%2Fadmin",
    );
    expect(redirectionConnexionInachevee("/admin/restaurants")).toBe(
      "/connexion/double-authentification?suivant=%2Fadmin%2Frestaurants",
    );
    expect(redirectionConnexionInachevee("/administrateurs")).toBe(
      "/connexion?suivant=%2Fadministrateurs",
    );
  });
});

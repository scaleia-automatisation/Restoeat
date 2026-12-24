import { describe, expect, it } from "vitest";
import { ecranParent, pasVersEcranPrecedent } from "./retour";

const site = (...chemins: string[]) => chemins.map((chemin) => `https://exemple.test${chemin}`);

describe("pasVersEcranPrecedent", () => {
  it("revient à l'écran précédent", () => {
    expect(pasVersEcranPrecedent(site("/app/a/cuisine", "/ecran/1"), 1)).toBe(-1);
  });
  it("saute le même écran rechargé avec d'autres filtres", () => {
    expect(
      pasVersEcranPrecedent(site("/app/a/caisse", "/app/a/ventes", "/app/a/ventes?jour=1"), 2),
    ).toBe(-2);
  });
  it("ne renvoie jamais vers la connexion", () => {
    expect(pasVersEcranPrecedent(site("/", "/connexion?suivant=/app", "/app/a"), 2)).toBeNull();
  });
  it("ne trouve rien quand la page est ouverte directement", () => {
    expect(pasVersEcranPrecedent(site("/ecran/1"), 0)).toBeNull();
    expect(pasVersEcranPrecedent([null, ...site("/ecran/1")], 1)).toBeNull();
  });
});

describe("ecranParent", () => {
  it("remonte à la rubrique depuis une fiche, à l'accueil depuis une rubrique", () => {
    const accueil = "/app/a/tableau-de-bord";
    expect(ecranParent("/app/a/caisse/sessions/9", "/app/a", accueil)).toBe("/app/a/caisse");
    expect(ecranParent("/app/a/caisse", "/app/a", accueil)).toBe(accueil);
  });
});

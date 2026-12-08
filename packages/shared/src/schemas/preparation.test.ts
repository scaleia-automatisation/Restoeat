import { describe, expect, it } from "vitest";
import {
  lireParametresEcran,
  niveauAttente,
  PARAMETRES_ECRAN_DEFAUT,
  schemaCodeAppairage,
  schemaCorrectionTache,
  schemaEcran,
  schemaParametresEcran,
  schemaPoste,
} from "./preparation";

describe("préparation et écrans", () => {
  it("valide un poste avec sa couleur", () => {
    expect(schemaPoste.safeParse({ nom: " Grill ", couleur: "#dc2626" }).data?.nom).toBe("Grill");
    expect(schemaPoste.safeParse({ nom: "Grill", couleur: "rouge" }).success).toBe(false);
  });

  it("valide un écran", () => {
    expect(
      schemaEcran.safeParse({
        nom: "Cuisine",
        type: "toutes_commandes",
        affichage: "par_commande",
        orientation: "auto",
      }).success,
    ).toBe(true);
    expect(
      schemaEcran.safeParse({ nom: "", type: "x", affichage: "par_commande", orientation: "auto" })
        .success,
    ).toBe(false);
  });

  it("paramètres : valeurs par défaut et seuils cohérents", () => {
    expect(PARAMETRES_ECRAN_DEFAUT).toMatchObject({
      confirmation: true,
      seuilAlerte: 10,
      seuilRetard: 20,
    });
    expect(schemaParametresEcran.safeParse({ seuilAlerte: 15, seuilRetard: 10 }).success).toBe(
      false,
    );
    expect(lireParametresEcran({ seuilAlerte: "x" })).toEqual(PARAMETRES_ECRAN_DEFAUT);
    expect(lireParametresEcran(null)).toEqual(PARAMETRES_ECRAN_DEFAUT);
    expect(lireParametresEcran({ confirmation: false }).confirmation).toBe(false);
  });

  it("normalise le code d'appairage", () => {
    expect(schemaCodeAppairage.safeParse("abcd-2345").data).toBe("ABCD2345");
    expect(schemaCodeAppairage.safeParse("ABCD1234").success).toBe(false);
    expect(schemaCodeAppairage.safeParse("ABC").success).toBe(false);
  });

  it("une correction demande une justification", () => {
    expect(schemaCorrectionTache.safeParse({ quantitePrete: "1", justification: "" }).success).toBe(
      false,
    );
    expect(
      schemaCorrectionTache.safeParse({ quantitePrete: "1", justification: "Tombé" }).data,
    ).toEqual({ quantitePrete: 1, justification: "Tombé" });
  });

  it("code couleur selon l'attente", () => {
    const seuils = { seuilAlerte: 10, seuilRetard: 20 };
    expect(niveauAttente(3, seuils)).toBe("normal");
    expect(niveauAttente(10, seuils)).toBe("alerte");
    expect(niveauAttente(25, seuils)).toBe("retard");
  });
});

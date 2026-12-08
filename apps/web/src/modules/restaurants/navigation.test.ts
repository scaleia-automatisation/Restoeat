import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@restoeat/shared";
import {
  entreeParSegment,
  entreesVisibles,
  NAVIGATION_RESTAURANT,
  premiereEntree,
} from "./navigation";

describe("navigation de l'espace restaurant", () => {
  it("n'utilise que des permissions connues et des segments uniques", () => {
    const segments = NAVIGATION_RESTAURANT.map((entree) => entree.segment);
    expect(new Set(segments).size).toBe(segments.length);
    for (const entree of NAVIGATION_RESTAURANT) {
      expect(PERMISSIONS).toContain(entree.permission);
    }
  });

  it("un propriétaire voit tout le menu", () => {
    expect(entreesVisibles(PERMISSIONS)).toHaveLength(NAVIGATION_RESTAURANT.length);
  });

  it("un cuisinier ne voit que ce que ses permissions autorisent", () => {
    const visibles = entreesVisibles(["preparation.valider", "catalogue.rupture"]);
    expect(visibles.map((entree) => entree.segment)).toEqual(["ruptures"]);
  });

  it("aucune permission : menu vide et pas de page d'arrivée", () => {
    expect(entreesVisibles([])).toEqual([]);
    expect(premiereEntree([])).toBeNull();
  });

  it("la page d'arrivée privilégie un module disponible", () => {
    expect(premiereEntree(PERMISSIONS)?.segment).toBe("tableau-de-bord");
    expect(premiereEntree(["encaissements.enregistrer", "parametres.modifier"])?.segment).toBe(
      "tables",
    );
    expect(premiereEntree(["commandes.creer"])?.segment).toBe("nouvelle-commande");
  });

  it("retrouve une entrée par son segment", () => {
    expect(entreeParSegment("caisse")?.blocAVenir).toBe("B11");
    expect(entreeParSegment("inconnu")).toBeUndefined();
  });
});

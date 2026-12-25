import { describe, expect, it } from "vitest";
import { schemaCommandeEnLigne, schemaNouvelleCommande } from "./commande";

const base = {
  cle: "7b0e3c1e-8a5f-4f43-9d2c-1f2e3d4c5b6a",
  mode: "sur_place",
  lignes: [{ produitId: "0b8f5c1e-8a5f-4f43-9d2c-1f2e3d4c5b6a", quantite: 2 }],
};

describe("schemaNouvelleCommande", () => {
  it("complète les valeurs par défaut", () => {
    const commande = schemaNouvelleCommande.parse(base);
    expect(commande.tableId).toBeNull();
    expect(commande.client).toEqual({ prenom: "", nom: "", telephone: "" });
    expect(commande.lignes[0]).toMatchObject({ varianteId: null, instructions: "", options: [] });
  });

  it("refuse un panier vide et une table hors sur place", () => {
    expect(schemaNouvelleCommande.safeParse({ ...base, lignes: [] }).success).toBe(false);
    expect(
      schemaNouvelleCommande.safeParse({
        ...base,
        mode: "emporter",
        tableId: "1b8f5c1e-8a5f-4f43-9d2c-1f2e3d4c5b6a",
      }).success,
    ).toBe(false);
  });

  it("refuse un téléphone invalide", () => {
    const resultat = schemaNouvelleCommande.safeParse({
      ...base,
      client: { telephone: "abc" },
    });
    expect(resultat.success).toBe(false);
  });

  it("demande l'adresse en livraison, l'heure reste facultative", () => {
    const livraison = { ...base, mode: "livraison" };
    expect(schemaNouvelleCommande.safeParse(livraison).success).toBe(false);
    const commande = schemaNouvelleCommande.parse({
      ...livraison,
      livraison: { adresse: " 12 rue Carnot " },
      heureSouhaitee: "2026-12-24T19:30:00.000Z",
    });
    expect(commande.livraison).toEqual({
      adresse: "12 rue Carnot",
      quartierId: null,
      indications: "",
    });
    expect(schemaNouvelleCommande.parse(base).heureSouhaitee).toBeNull();
  });
});

describe("schemaCommandeEnLigne", () => {
  const base = {
    cle: "6f1b3c2e-1d2a-4b5c-8d9e-0f1a2b3c4d5e",
    mode: "click_collect",
    client: { prenom: "Moussa", telephone: "77 123 45 67" },
    lignes: [{ produitId: "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d", quantite: 2 }],
  };

  it("accepte une commande dès que possible", () => {
    const commande = schemaCommandeEnLigne.parse(base);
    expect(commande.programmeePour).toBeNull();
    expect(commande.lignes[0]!.options).toEqual([]);
  });

  it("exige le prénom et le téléphone du client", () => {
    expect(
      schemaCommandeEnLigne.safeParse({
        ...base,
        client: { prenom: "", telephone: "77 123 45 67" },
      }).success,
    ).toBe(false);
    expect(
      schemaCommandeEnLigne.safeParse({ ...base, client: { prenom: "Moussa", telephone: "" } })
        .success,
    ).toBe(false);
  });

  it("accepte le sur place (QR code) sans téléphone, et un créneau ISO", () => {
    expect(
      schemaCommandeEnLigne.safeParse({
        ...base,
        mode: "sur_place",
        client: { prenom: "Moussa", telephone: "" },
      }).success,
    ).toBe(true);
    expect(schemaCommandeEnLigne.safeParse({ ...base, mode: "emporter" }).success).toBe(false);
    expect(
      schemaCommandeEnLigne.safeParse({ ...base, programmeePour: "2026-12-08T12:15:00+00:00" })
        .success,
    ).toBe(true);
  });

  it("exige l'adresse pour une livraison", () => {
    expect(schemaCommandeEnLigne.safeParse({ ...base, mode: "livraison" }).success).toBe(false);
    const livraison = schemaCommandeEnLigne.parse({
      ...base,
      mode: "livraison",
      livraison: { adresse: "12 rue Carnot, Plateau" },
    });
    expect(livraison.livraison).toEqual({
      adresse: "12 rue Carnot, Plateau",
      quartierId: null,
      indications: "",
      latitude: null,
      longitude: null,
    });
  });

  it("accepte un e-mail facultatif et refuse un e-mail invalide", () => {
    expect(schemaCommandeEnLigne.parse(base).client.email).toBe("");
    expect(
      schemaCommandeEnLigne.safeParse({
        ...base,
        client: { ...base.client, email: "moussa@exemple.sn" },
      }).success,
    ).toBe(true);
    const invalide = schemaCommandeEnLigne.safeParse({
      ...base,
      client: { ...base.client, email: "moussa" },
    });
    expect(invalide.error?.issues[0]?.message).toBe("Adresse e-mail invalide.");
  });
});

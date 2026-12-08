import { describe, expect, it } from "vitest";
import { schemaAccesSupport, schemaParametresPlateforme } from "./admin";

describe("schemaAccesSupport", () => {
  it("accepte un accès valide", () => {
    expect(
      schemaAccesSupport.parse({ motif: " Aide à la carte ", mode: "lecture", duree: "30" }),
    ).toEqual({ motif: "Aide à la carte", mode: "lecture", duree: 30 });
  });
  it("refuse un motif court, un mode inconnu ou une durée hors liste", () => {
    expect(schemaAccesSupport.safeParse({ motif: "ok", mode: "lecture", duree: 30 }).success).toBe(
      false,
    );
    expect(schemaAccesSupport.safeParse({ motif: "Aide", mode: "total", duree: 30 }).success).toBe(
      false,
    );
    expect(
      schemaAccesSupport.safeParse({ motif: "Aide carte", mode: "lecture", duree: 500 }).success,
    ).toBe(false);
  });
});

describe("schemaParametresPlateforme", () => {
  it("transforme les champs vides en null", () => {
    expect(
      schemaParametresPlateforme.parse({
        contactNom: "Restoeat",
        contactEmail: "",
        contactTelephone: "",
        delaiGraceJours: "7",
      }),
    ).toEqual({
      contactNom: "Restoeat",
      contactEmail: null,
      contactTelephone: null,
      delaiGraceJours: 7,
    });
  });
  it("refuse un délai de grâce négatif ou trop long", () => {
    const base = { contactNom: "Restoeat", contactEmail: "", contactTelephone: "" };
    expect(schemaParametresPlateforme.safeParse({ ...base, delaiGraceJours: "-1" }).success).toBe(
      false,
    );
    expect(schemaParametresPlateforme.safeParse({ ...base, delaiGraceJours: "90" }).success).toBe(
      false,
    );
  });
});

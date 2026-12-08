import { describe, expect, it } from "vitest";
import { z } from "zod";
import { echec, echecValidation, succes } from "./resultat";

describe("Resultat", () => {
  it("construit un succès", () => {
    expect(succes({ id: 1 })).toEqual({ ok: true, donnees: { id: 1 } });
  });

  it("construit un échec sans champs", () => {
    expect(echec("ACCES_REFUSE", "Accès refusé.")).toEqual({
      ok: false,
      erreur: { code: "ACCES_REFUSE", message: "Accès refusé." },
    });
  });

  it("transforme une erreur Zod en erreurs par champ", () => {
    const schema = z.object({ nom: z.string().min(1, "Le nom est obligatoire.") });
    const analyse = schema.safeParse({ nom: "" });
    if (analyse.success) throw new Error("La validation aurait dû échouer.");
    const resultat = echecValidation(analyse.error);
    expect(resultat).toEqual({
      ok: false,
      erreur: {
        code: "DONNEES_INVALIDES",
        message: "Certaines informations sont invalides.",
        champs: { nom: "Le nom est obligatoire." },
      },
    });
  });
});

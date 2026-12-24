import { describe, expect, it } from "vitest";
import { avecNumeroAffiche, numeroCommande } from "./numero-commande";

describe("numéro de commande", () => {
  it("montre la lettre du mode et le rang", () => {
    expect(numeroCommande({ numero: 14, numero_affiche: "L12" })).toBe("L12");
  });

  it("garde le numéro des tickets émis avant les lettres", () => {
    expect(numeroCommande({ numero: 3 })).toBe("3");
  });

  it("remplace le rang interne", () => {
    expect(
      avecNumeroAffiche<{ id: string; numero: string }>({
        id: "a",
        numero: 2,
        numero_affiche: "E1",
      }),
    ).toMatchObject({ id: "a", numero: "E1" });
  });
});

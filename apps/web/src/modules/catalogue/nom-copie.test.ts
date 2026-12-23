import { describe, expect, it } from "vitest";
import { nomCopie } from "./nom-copie";

describe("nomCopie", () => {
  it("ajoute « (copie) », puis un numéro si le nom est pris", () => {
    expect(nomCopie("Viandes", ["Viandes"])).toBe("Viandes (copie)");
    expect(nomCopie("Viandes", ["VIANDES (COPIE)"])).toBe("Viandes (copie 2)");
    expect(nomCopie("Viandes", ["Viandes (copie)", "Viandes (copie 2)"])).toBe("Viandes (copie 3)");
  });

  it("ne cumule pas les suffixes en copiant une copie", () => {
    expect(nomCopie("Viandes (copie)", ["Viandes", "Viandes (copie)"])).toBe("Viandes (copie 2)");
  });

  it("reste dans la limite de 80 caractères", () => {
    const copie = nomCopie("a".repeat(80), []);
    expect(copie).toHaveLength(80);
    expect(copie.endsWith(" (copie)")).toBe(true);
  });
});

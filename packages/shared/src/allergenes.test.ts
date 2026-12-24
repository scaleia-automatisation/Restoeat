import { describe, expect, it } from "vitest";
import { ALLERGENES, normaliserAllergenes } from "./allergenes";

describe("allergènes", () => {
  it("compte les 14 allergènes réglementaires", () => {
    expect(new Set(ALLERGENES).size).toBe(14);
  });

  it("reconnaît les anciennes saisies malgré les accents, majuscules et pluriels", () => {
    expect(normaliserAllergenes(["Arachide", "lait", "Œuf", "oeufs", "Fruit à coque"])).toEqual([
      "arachides",
      "lait",
      "œufs",
      "fruits à coque",
    ]);
  });

  it("garde un allergène inconnu et retire les vides", () => {
    expect(normaliserAllergenes([" ", "kiwi", "gluten"])).toEqual(["kiwi", "gluten"]);
  });
});

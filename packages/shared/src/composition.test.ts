import { describe, expect, it } from "vitest";
import { prixUnitaire, verifierSelection, type EtapeDisponible } from "./composition";

const etapes: EtapeDisponible[] = [
  {
    id: "pain",
    titre: "Pain",
    obligatoire: true,
    choixMin: 1,
    choixMax: 1,
    choix: [
      { id: "brioche", nom: "Brioche", prixSupplement: 0, quantiteMax: 1, actif: true },
      { id: "complet", nom: "Complet", prixSupplement: 100, quantiteMax: 1, actif: false },
    ],
  },
  {
    id: "sup",
    titre: "Suppléments",
    obligatoire: false,
    choixMin: 0,
    choixMax: null,
    choix: [
      { id: "bacon", nom: "Bacon", prixSupplement: 300, quantiteMax: 3, actif: true },
      { id: "oeuf", nom: "Œuf", prixSupplement: 200, quantiteMax: 1, actif: true },
    ],
  },
];

describe("composition", () => {
  it("accepte une sélection valide et calcule le prix", () => {
    const selection = [
      { choixId: "brioche", quantite: 1 },
      { choixId: "bacon", quantite: 3 },
      { choixId: "oeuf", quantite: 1 },
    ];
    expect(verifierSelection(etapes, selection)).toEqual([]);
    expect(prixUnitaire(3000, null, etapes, selection)).toBe(3000 + 900 + 200);
    expect(prixUnitaire(3000, 4200, etapes, selection)).toBe(4200 + 900 + 200);
  });

  it("exige les étapes obligatoires", () => {
    expect(verifierSelection(etapes, [])).toEqual([
      { etapeId: "pain", message: "« Pain » : faites un choix." },
    ]);
  });

  it("refuse les dépassements, les choix indisponibles et inconnus", () => {
    const messages = verifierSelection(etapes, [
      { choixId: "brioche", quantite: 1 },
      { choixId: "complet", quantite: 1 },
      { choixId: "bacon", quantite: 4 },
      { choixId: "inconnu", quantite: 1 },
    ]).map((probleme) => probleme.message);
    expect(messages).toContain("« Complet » n'est pas disponible.");
    expect(messages).toContain("« Bacon » : 3 au maximum.");
    expect(messages).toContain("Un choix n'existe plus.");
    expect(messages).toContain("« Pain » : 1 choix au maximum.");
  });

  it("refuse un choix en double", () => {
    expect(
      verifierSelection(etapes, [
        { choixId: "brioche", quantite: 1 },
        { choixId: "oeuf", quantite: 1 },
        { choixId: "oeuf", quantite: 1 },
      ]),
    ).toEqual([{ etapeId: "sup", message: "« Œuf » est en double." }]);
  });
});

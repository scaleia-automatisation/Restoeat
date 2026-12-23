import { describe, expect, it } from "vitest";
import { prixChoix, prixUnitaire, verifierSelection, type EtapeDisponible } from "./composition";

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

describe("prix par ligne : Prix de base, QTE, Prix supplément, Nbre sup maxi, Qté ajout sup", () => {
  // Poulet : 200 pour 1 inclus, 3 suppléments au plus, 500 chacun à partir du 3e.
  const poulet = {
    id: "poulet",
    nom: "Poulet",
    prixSupplement: 200,
    quantiteMax: 4,
    quantiteIncluse: 1,
    prixQuantiteSup: 500,
    seuilSupplement: 3,
    actif: true,
  };
  const viande: EtapeDisponible = {
    id: "viande",
    titre: "Viande",
    obligatoire: true,
    choixMin: 1,
    choixMax: 1,
    choix: [poulet, { ...poulet, id: "boeuf", nom: "Bœuf", quantiteIncluse: 2 }],
  };

  it("ajoute le prix du supplément à partir de Qté ajout sup", () => {
    expect([1, 2, 3, 4].map((quantite) => prixChoix(poulet, quantite))).toEqual([
      200, 200, 700, 1200,
    ]);
  });

  it("facture dès le premier quand Qté ajout sup vaut 1", () => {
    const oeuf = { ...poulet, prixSupplement: 0, prixQuantiteSup: 100, seuilSupplement: 1 };
    expect([1, 2].map((quantite) => prixChoix(oeuf, quantite))).toEqual([100, 200]);
  });

  it("garde l'ancien calcul sans Prix supplément", () => {
    expect(prixChoix({ prixSupplement: 300, quantiteMax: 3 }, 3)).toBe(900);
  });

  it("ne compte pas les suppléments dans le maximum de l'étape", () => {
    const selection = [{ choixId: "poulet", quantite: 4 }];
    expect(verifierSelection([viande], selection)).toEqual([]);
    expect(prixUnitaire(3000, null, [viande], selection)).toBe(4200);
  });

  it("refuse moins que la quantité incluse et plus que le maximum", () => {
    const message = (choixId: string, quantite: number) =>
      verifierSelection([viande], [{ choixId, quantite }]).map((p) => p.message);
    expect(message("boeuf", 1)).toEqual(["« Bœuf » : 2 au minimum."]);
    expect(message("poulet", 5)).toEqual(["« Poulet » : 4 au maximum."]);
  });
});

import { describe, expect, it } from "vitest";
import { trierTables } from "./tri";

const noms = (...liste: string[]) => trierTables(liste.map((nom) => ({ nom }))).map((t) => t.nom);

describe("tri des tables", () => {
  it("range la table 9 après la table 8 et la 10 après la 9", () => {
    expect(noms("10", "9", "1", "11", "2", "8", "100")).toEqual([
      "1",
      "2",
      "8",
      "9",
      "10",
      "11",
      "100",
    ]);
  });

  it("ne tient pas compte de la zone", () => {
    const tables = [
      { nom: "9", zone: null },
      { nom: "1", zone: "Salle" },
      { nom: "8", zone: "Terrasse" },
    ];
    expect(trierTables(tables).map((table) => table.nom)).toEqual(["1", "8", "9"]);
  });

  it("trie aussi le numéro placé dans un nom, après les numéros seuls", () => {
    expect(noms("VIP", "T10", "Étage 2", "T2", "3", "t1", "Étage 10")).toEqual([
      "3",
      "Étage 2",
      "Étage 10",
      "t1",
      "T2",
      "T10",
      "VIP",
    ]);
  });

  it("garde l'ordre reçu à nom équivalent et ne modifie pas la liste d'origine", () => {
    const tables = [
      { id: "b", nom: "2" },
      { id: "a", nom: "02" },
      { id: "c", nom: " 1 " },
    ];
    expect(trierTables(tables).map((table) => table.id)).toEqual(["c", "b", "a"]);
    expect(tables.map((table) => table.id)).toEqual(["b", "a", "c"]);
  });
});

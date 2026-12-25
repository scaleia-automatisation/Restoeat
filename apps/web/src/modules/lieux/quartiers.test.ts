import { describe, expect, it } from "vitest";
import {
  chercherQuartiers,
  fourchettePrix,
  libellePrixLivraison,
  trierQuartiers,
} from "./quartiers";

const noms = (liste: { nom: string }[]) => liste.map(({ nom }) => nom);
const quartiers = [{ nom: "Point E" }, { nom: "Médina" }, { nom: "Étoudi" }, { nom: "Zone B" }];

describe("quartiers de livraison", () => {
  it("trie sans tenir compte des accents", () => {
    expect(noms(trierQuartiers(quartiers))).toEqual(["Étoudi", "Médina", "Point E", "Zone B"]);
  });

  it("cherche sans accents, majuscules ni ponctuation", () => {
    expect(noms(chercherQuartiers(quartiers, "MEDI"))).toEqual(["Médina"]);
    expect(noms(chercherQuartiers(quartiers, "point-e"))).toEqual(["Point E"]);
    expect(chercherQuartiers(quartiers, " ")).toHaveLength(4);
    expect(chercherQuartiers(quartiers, "Rufisque")).toEqual([]);
  });

  it("résume les prix", () => {
    const lisible = (texte: string) => texte.replace(/\s/g, " ");
    expect(libellePrixLivraison(0, "XOF")).toBe("Gratuit");
    expect(lisible(fourchettePrix([{ prix: 500 }, { prix: 500 }], "XOF"))).toBe("500 FCFA");
    expect(lisible(fourchettePrix([{ prix: 1500 }, { prix: 0 }], "XOF"))).toBe(
      "de 0 FCFA à 1 500 FCFA",
    );
  });
});

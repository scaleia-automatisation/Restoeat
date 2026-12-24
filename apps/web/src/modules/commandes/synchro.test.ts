import { describe, expect, it } from "vitest";
import { pageSynchronisee } from "./synchro";

describe("pages synchronisées entre caisses", () => {
  it("suit les commandes, la caisse, les tables et le tableau de bord", () => {
    for (const page of ["commandes", "commandes/abc", "caisse", "caisse/ventes", "tables"]) {
      expect(pageSynchronisee(`/app/chez-awa/${page}`, "chez-awa")).toBe(true);
    }
  });

  it("laisse les autres pages tranquilles", () => {
    expect(pageSynchronisee("/app/chez-awa/nouvelle-commande", "chez-awa")).toBe(false);
    expect(pageSynchronisee("/app/chez-awa/catalogue", "chez-awa")).toBe(false);
    expect(pageSynchronisee("/app/autre/commandes", "chez-awa")).toBe(false);
  });
});

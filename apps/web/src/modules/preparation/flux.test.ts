import { describe, expect, it } from "vitest";
import { grouperParCommande, lireFlux, minutesEcoulees, type TacheEcran } from "./flux";

function tache(id: string, commande: string, numero: number): TacheEcran {
  return {
    id,
    commande_id: commande,
    numero,
    mode: "sur_place",
    emplacement: null,
    prenom_client: null,
    instructions_commande: null,
    commande_recue_le: "2026-12-08T10:00:00Z",
    produit: "Burger",
    variante: null,
    instructions: null,
    options: [],
    quantite: 1,
    quantite_prete: 0,
    statut: "en_attente",
    poste: null,
  };
}

describe("flux d'un écran", () => {
  it("regroupe par commande en gardant l'ordre d'arrivée", () => {
    const commandes = grouperParCommande([
      tache("t1", "c1", 1),
      tache("t2", "c2", 2),
      tache("t3", "c1", 1),
    ]);
    expect(commandes.map((c) => [c.numero, c.taches.map((t) => t.id)])).toEqual([
      [1, ["t1", "t3"]],
      [2, ["t2"]],
    ]);
  });

  it("compte les minutes écoulées sans valeur négative", () => {
    const debut = "2026-12-08T10:00:00Z";
    expect(minutesEcoulees(debut, Date.parse("2026-12-08T10:12:30Z"))).toBe(12);
    expect(minutesEcoulees(debut, Date.parse("2026-12-08T09:59:00Z"))).toBe(0);
  });

  it("complète les paramètres de l'écran", () => {
    const flux = lireFlux({
      ecran: { id: "e", parametres: { son: false } },
      appareil: false,
      bloque: null,
      maintenant: "",
      taches: null,
    });
    expect(flux.ecran.parametres).toMatchObject({ son: false, confirmation: true });
    expect(flux.taches).toEqual([]);
  });
});

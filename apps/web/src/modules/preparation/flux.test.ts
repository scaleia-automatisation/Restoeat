import { describe, expect, it } from "vitest";
import {
  colonnesPubliques,
  grouperParCommande,
  lireFlux,
  minutesEcoulees,
  minutesRestantes,
  optionsParEtape,
  type CommandeAffichee,
  type TacheEcran,
} from "./flux";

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
    estimee_le: null,
  };
}

function affichee(numero: number, statut: CommandeAffichee["statut"], preteLe: string | null) {
  return {
    id: String(numero),
    numero,
    prenom: null,
    statut,
    mode: "emporter" as const,
    emplacement: null,
    prete_le: preteLe,
    estimee_le: null,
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

  it("minutes restantes avant l'heure estimée", () => {
    const maintenant = Date.parse("2026-12-08T10:00:00Z");
    expect(minutesRestantes(null, maintenant)).toBeNull();
    expect(minutesRestantes("2026-12-08T10:07:10Z", maintenant)).toBe(8);
    expect(minutesRestantes("2026-12-08T09:50:00Z", maintenant)).toBe(0);
  });

  it("contenu d'une commande : choix regroupés par étape", () => {
    expect(optionsParEtape([])).toEqual([]);
    expect(
      optionsParEtape([
        { etape: "Cuisson", nom: "À point", quantite: 1 },
        { etape: "Suppléments", nom: "Fromage", quantite: 2 },
        { etape: "Suppléments", nom: "Œuf", quantite: 1 },
      ]),
    ).toEqual([
      { etape: "Cuisson", choix: "À point" },
      { etape: "Suppléments", choix: "2 × Fromage, Œuf" },
    ]);
  });

  it("écran public : deux colonnes, les dernières prêtes en premier", () => {
    const { enPreparation, pretes } = colonnesPubliques([
      affichee(1, "prete", "2026-12-08T10:00:00Z"),
      affichee(2, "en_preparation", null),
      affichee(3, "prete", "2026-12-08T10:05:00Z"),
      affichee(4, "nouvelle", null),
    ]);
    expect(enPreparation.map((c) => c.numero)).toEqual([2, 4]);
    expect(pretes.map((c) => c.numero)).toEqual([3, 1]);
  });
});

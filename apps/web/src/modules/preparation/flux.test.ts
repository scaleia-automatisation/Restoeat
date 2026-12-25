import { describe, expect, it } from "vitest";
import {
  choixAPreparer,
  colonnesPubliques,
  grouperParCommande,
  libelleEcoule,
  libelleHeurePrevue,
  lireFlux,
  minutesEcoulees,
  minutesRestantes,
  lignesDeChoix,
  pageEcran,
  type CommandeAffichee,
  type TacheEcran,
} from "./flux";

function tache(id: string, commande: string, numero: string): TacheEcran {
  return {
    id,
    commande_id: commande,
    numero,
    mode: "sur_place",
    emplacement: null,
    prenom_client: null,
    instructions_commande: null,
    commande_recue_le: "2026-12-08T10:00:00Z",
    statut_paiement: "non_payee",
    origine: "caisse",
    heure_prevue: null,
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

function affichee(numero: string, statut: CommandeAffichee["statut"], preteLe: string | null) {
  return {
    id: numero,
    numero,
    prenom: null,
    statut,
    mode: "emporter" as const,
    emplacement: null,
    recue_le: "2026-12-08T10:00:00Z",
    heure_prevue: null,
    adresse_livraison: null,
    prete_le: preteLe,
    estimee_le: null,
  };
}

describe("flux d'un écran", () => {
  it("dit à un poste quels choix le concernent", () => {
    const frites = { etape: "Avec", nom: "Frites", quantite: 2, a_preparer: true };
    const pain = { etape: "Pain", nom: "Pain noir", quantite: 1, a_preparer: false };
    expect(choixAPreparer([pain, frites])).toBe("2 × Frites");
    expect(choixAPreparer([pain])).toBe("");
  });

  it("regroupe par commande en gardant l'ordre d'arrivée", () => {
    const commandes = grouperParCommande([
      tache("t1", "c1", "S1"),
      tache("t2", "c2", "L1"),
      tache("t3", "c1", "S1"),
    ]);
    expect(commandes.map((c) => [c.numero, c.taches.map((t) => t.id)])).toEqual([
      ["S1", ["t1", "t3"]],
      ["L1", ["t2"]],
    ]);
  });

  it("montre 8 commandes par page et revient à la dernière page quand des commandes partent", () => {
    const onze = Array.from({ length: 11 }, (_, rang) => rang + 1);
    expect(pageEcran(onze, 0)).toEqual({
      page: 0,
      pages: 2,
      visibles: [1, 2, 3, 4, 5, 6, 7, 8],
      avant: 0,
      apres: 3,
    });
    expect(pageEcran(onze, 1)).toMatchObject({ visibles: [9, 10, 11], avant: 8, apres: 0 });
    expect(pageEcran(onze.slice(0, 8), 1)).toMatchObject({ page: 0, pages: 1, apres: 0 });
    expect(pageEcran([], 3)).toMatchObject({ page: 0, pages: 1, visibles: [] });
  });

  it("range les étapes et les choix dans l'ordre de clic", () => {
    expect(
      lignesDeChoix([
        { etape: "Sauce", nom: "Mayo", quantite: 2 },
        { etape: "Cuisson", nom: "À point", quantite: 1 },
        { etape: "Sauce", nom: "Ketchup", quantite: 1 },
      ]),
    ).toEqual(["2 × Mayo, Ketchup", "À point"]);
  });

  it("dit depuis combien de temps la commande est enregistrée", () => {
    const maintenant = Date.parse("2026-12-08T10:00:30Z");
    expect(libelleEcoule("2026-12-08T10:00:00Z", maintenant)).toBe("0 MN");
    expect(libelleEcoule("2026-12-08T09:55:00Z", maintenant)).toBe("5 MN");
    expect(libelleEcoule("2026-12-08T08:55:00Z", maintenant)).toBe("1h05");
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

  it("montre le numéro avec la lettre du mode, pas le rang interne", () => {
    const brut = { ...tache("t1", "c1", ""), numero: 14, numero_affiche: "L12" };
    const flux = lireFlux({ ecran: { id: "e", parametres: {} }, taches: [brut], commandes: [] });
    expect(flux.taches[0]!.numero).toBe("L12");
  });

  it("minutes restantes avant l'heure estimée", () => {
    const maintenant = Date.parse("2026-12-08T10:00:00Z");
    expect(minutesRestantes(null, maintenant)).toBeNull();
    expect(minutesRestantes("2026-12-08T10:07:10Z", maintenant)).toBe(8);
    expect(minutesRestantes("2026-12-08T09:50:00Z", maintenant)).toBe(0);
  });

  it("contenu d'une commande : une ligne par étape, sans son titre", () => {
    expect(lignesDeChoix([])).toEqual([]);
    expect(
      lignesDeChoix([
        { etape: "Cuisson", nom: "À point", quantite: 1 },
        { etape: "Suppléments", nom: "Fromage", quantite: 2 },
        { etape: "Suppléments", nom: "Œuf", quantite: 1 },
      ]),
    ).toEqual(["À point", "2 × Fromage, Œuf"]);
  });

  it("écran public : deux colonnes, les dernières prêtes en premier", () => {
    const { enPreparation, pretes } = colonnesPubliques([
      affichee("E1", "prete", "2026-12-08T10:00:00Z"),
      affichee("S1", "en_preparation", null),
      affichee("L1", "prete", "2026-12-08T10:05:00Z"),
      affichee("S2", "nouvelle", null),
    ]);
    expect(enPreparation.map((c) => c.numero)).toEqual(["S1", "S2"]);
    expect(pretes.map((c) => c.numero)).toEqual(["L1", "E1"]);
  });

  it("affiche l'heure demandée dans le fuseau du restaurant", () => {
    const maintenant = Date.parse("2026-12-24T12:00:00Z");
    const heure = "2026-12-24T18:30:00Z";
    expect(libelleHeurePrevue("livraison", heure, "Europe/Paris", maintenant)).toBe(
      "Livraison à 19:30",
    );
    expect(libelleHeurePrevue("click_collect", heure, "Africa/Dakar", maintenant)).toBe(
      "Retrait à 18:30",
    );
    expect(libelleHeurePrevue("emporter", "2026-12-25T18:30:00Z", "Africa/Dakar", maintenant)).toBe(
      "Retrait le 25/12 à 18:30",
    );
    expect(libelleHeurePrevue("sur_place", heure, "Africa/Dakar", maintenant)).toBeNull();
    expect(libelleHeurePrevue("livraison", null, "Africa/Dakar", maintenant)).toBeNull();
  });
});

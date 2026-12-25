import { describe, expect, it } from "vitest";
import { encoderEpos, encoderEscPos, encoderTexte } from "./escpos";
import {
  blocsEnTexte,
  colonnesPapier,
  couperTexte,
  ligneDeuxColonnes,
  rendreDocument,
  schemaImprimante,
  schemaRegleImpression,
  type ContenuBon,
  type ContenuTicketCaisse,
} from "./rendu";

const bon: ContenuBon = {
  document: "ticket_preparation",
  restaurant: "Chez Awa",
  fuseau: "Africa/Dakar",
  devise: "XOF",
  numero: 57,
  numero_affiche: "S42",
  mode: "sur_place",
  emplacement: "Table 3",
  prenom: "Moussa",
  instructions: "Allergie arachide",
  cree_le: "2026-12-08T12:30:00Z",
  poste: "Grill",
  total: null,
  lignes: [
    {
      quantite: 2,
      nom: "Burger",
      variante: "Double",
      instructions: "Sans oignon",
      options: [{ nom: "Frites", quantite: 1 }],
    },
  ],
};

describe("mise en page", () => {
  it("adapte les colonnes au papier", () => {
    expect(colonnesPapier(58)).toBe(32);
    expect(colonnesPapier(80)).toBe(48);
  });
  it("coupe sans casser les mots", () => {
    expect(couperTexte("un deux trois quatre", 9)).toEqual(["un deux", "trois", "quatre"]);
    expect(couperTexte("abcdefghij", 4)).toEqual(["abcd", "efgh", "ij"]);
  });
  it("aligne le montant à droite", () => {
    const [ligne] = ligneDeuxColonnes("1 x Soda", "500 FCFA", 32);
    expect(ligne).toHaveLength(32);
    expect(ligne?.endsWith("500 FCFA")).toBe(true);
  });
});

describe("rendu des documents", () => {
  it("nom et téléphone du client qui vient retirer sa commande", () => {
    const retrait = { ...bon, mode: "emporter", nom: "Diop", telephone: "77 123 45 67" };
    const t = blocsEnTexte(rendreDocument(retrait, { largeurMm: 58 }), 58);
    expect(t).toContain("Moussa Diop");
    expect(t).toContain("Tél. 77 123 45 67");
  });
  it("bon de préparation : poste, numéro, instructions, sans prix", () => {
    const t = blocsEnTexte(rendreDocument(bon, { largeurMm: 80 }), 80);
    expect(t).toContain("GRILL");
    expect(t).toContain("N° S42");
    expect(t).toContain("Sur place - Table 3");
    expect(t).toContain("08/12/2026 12:30");
    expect(t).toContain("2 x Burger (Double)");
    expect(t).toContain("+ Frites");
    expect(t).toContain("! Sans oignon");
    expect(t).toContain("Note : Allergie arachide");
    expect(t).not.toContain("FCFA");
    expect(t).not.toContain("DUPLICATA");
  });
  it("un trait entre deux produits, sur les bons et le ticket de caisse", () => {
    const trait = "-".repeat(48);
    const lignes = [
      { quantite: 1, nom: "Poulet", prix: 4000, prix_unitaire: 4000 },
      { quantite: 1, nom: "Burger", prix: 4500, prix_unitaire: 4500, options: [{ nom: "Pain" }] },
      { quantite: 2, nom: "Soda", prix: 1000, prix_unitaire: 500 },
    ];
    const attendu = [
      trait,
      expect.stringMatching(/^1 x Poulet/),
      trait,
      expect.stringMatching(/^1 x Burger/),
      "+ Pain",
      trait,
      expect.stringMatching(/^2 x Soda/),
    ];
    const contenus: (ContenuBon | ContenuTicketCaisse)[] = [
      { ...bon, instructions: null, lignes },
      { ...bon, instructions: null, document: "ticket_client", lignes },
      { document: "ticket_caisse", numero_ticket: 1, devise: "XOF", ticket: { lignes } },
    ];
    for (const contenu of contenus) {
      const t = blocsEnTexte(rendreDocument(contenu, { largeurMm: 80 }), 80).split("\n");
      const debut = t.findIndex((l) => l.startsWith("1 x Poulet")) - 1;
      expect(t.slice(debut, debut + attendu.length)).toEqual(attendu);
    }
  });
  it("marque les duplicatas", () => {
    expect(blocsEnTexte(rendreDocument(bon, { largeurMm: 58, duplicata: true }), 58)).toContain(
      "** DUPLICATA **",
    );
  });
  it("bon client : prix et total", () => {
    const t = blocsEnTexte(
      rendreDocument(
        {
          ...bon,
          document: "ticket_client",
          poste: null,
          total: 6000,
          lignes: [{ quantite: 2, nom: "Burger", prix: 6000 }],
        },
        { largeurMm: 80 },
      ),
      80,
    );
    expect(t).toMatch(/2 x Burger\s+6 000 FCFA/);
    expect(t).toMatch(/TOTAL\s+6 000 FCFA/);
    expect(t).toContain("pas un ticket de caisse");
  });
  it("bon client livré : adresse, téléphone et frais", () => {
    const t = blocsEnTexte(
      rendreDocument(
        {
          ...bon,
          document: "ticket_client",
          mode: "livraison",
          poste: null,
          total: 7000,
          pour_le: "2026-12-08T19:30:00Z",
          livraison: {
            adresse: "12 rue Carnot, Plateau",
            indications: "2e étage",
            telephone: "77 123 45 67",
            frais: 1000,
          },
          lignes: [{ quantite: 2, nom: "Burger", prix: 6000 }],
        },
        { largeurMm: 80 },
      ),
      80,
    );
    expect(t).toContain("LIVRAISON : 08/12/2026 19:30");
    expect(t).toContain("Livraison : 12 rue Carnot, Plateau");
    expect(t).toContain("Tél. 77 123 45 67");
    expect(t).toMatch(/Livraison\s+1 000 FCFA/);
    expect(t).toMatch(/TOTAL\s+7 000 FCFA/);
  });
  it("ticket de caisse : TVA, paiements, rendu", () => {
    const ticket: ContenuTicketCaisse = {
      document: "ticket_caisse",
      numero_ticket: 7,
      devise: "EUR",
      ticket: {
        restaurant: { nom: "Chez Awa", numero_tva: "FR123", fuseau_horaire: "Europe/Paris" },
        commande: { numero: 3, mode: "emporter", cree_le: "2026-12-08T12:00:00Z" },
        lignes: [
          {
            quantite: 1,
            nom: "Menu",
            prix_unitaire: 1450,
            options: [{ nom: "Dessert", quantite: 1, prix_supplement: 250 }],
          },
        ],
        total: 1450,
        remise: 0,
        a_payer: 1450,
        tva: [{ taux_pdm: 1000, base_ttc: 1450, tva: 132 }],
        paiements: [{ moyen: "Espèces", montant: 1450, recu: 2000, rendu: 550 }],
      },
    };
    const t = blocsEnTexte(rendreDocument(ticket, { largeurMm: 80 }), 80);
    expect(t).toContain("Ticket n° 7");
    expect(t).toMatch(/1 x Menu\s+14,50 €/);
    expect(t).toMatch(/TOTAL TTC\s+14,50 €/);
    expect(t).toMatch(/dont TVA 10 %\s+1,32 €/);
    expect(t).toMatch(/Rendu\s+5,50 €/);
  });
  it("code promo et carte de fidélité sur le bon du client et le ticket", () => {
    const promo = { code_promo: "1234", code_promo_pourcentage: 10, carte_fidelite: "FID-7" };
    const bonClient = blocsEnTexte(
      rendreDocument(
        {
          document: "ticket_client",
          restaurant: "Chez Awa",
          devise: "XOF",
          numero: 4,
          lignes: [{ quantite: 1, nom: "Yassa", prix: 3000 }],
          remise: 300,
          total: 2700,
          ...promo,
        } as ContenuBon,
        { largeurMm: 80 },
      ),
      80,
    );
    expect(bonClient).toMatch(/Code promo 1234 \(-10 %\)\s+-300 FCFA/);
    expect(bonClient).toMatch(/TOTAL\s+2 700 FCFA/);
    expect(bonClient).toContain("Carte de fidélité : FID-7");
    const ticket = blocsEnTexte(
      rendreDocument(
        {
          document: "ticket_caisse",
          numero_ticket: 8,
          devise: "XOF",
          ticket: { total: 3000, remise: 300, a_payer: 2700, ...promo },
        },
        { largeurMm: 80 },
      ),
      80,
    );
    expect(ticket).toMatch(/Code promo 1234 \(-10 %\)\s+-300 FCFA/);
    expect(ticket).toContain("Carte de fidélité : FID-7");
  });
  it("impression de test", () => {
    const t = blocsEnTexte(
      rendreDocument(
        { document: "test", restaurant: "Chez Awa", imprimante: "Caisse" },
        { largeurMm: 80 },
      ),
      80,
    );
    expect(t).toContain("Impression de test");
    expect(t).toContain("Imprimante : Caisse");
  });
});

describe("encodage", () => {
  it("encode les accents en PC858", () => {
    expect(encoderTexte("é€ç")).toEqual([0x82, 0xd5, 0x87]);
    expect(encoderTexte("ő")).toEqual([0x6f]);
    expect(encoderTexte("😀")).toEqual([0x3f]);
  });
  it("ESC/POS : initialise, sélectionne la page de code et coupe", () => {
    const octets = Array.from(encoderEscPos(rendreDocument(bon, { largeurMm: 80 }), 80));
    expect(octets.slice(0, 5)).toEqual([0x1b, 0x40, 0x1b, 0x74, 19]);
    expect(octets.slice(-4)).toEqual([0x1d, 0x56, 66, 0]);
  });
  it("ePOS : XML échappé avec coupe", () => {
    const xml = encoderEpos([{ type: "texte", texte: "A & B <C>" }, { type: "coupe" }], 80);
    expect(xml).toContain("A &amp; B &lt;C&gt;");
    expect(xml).toContain('<cut type="feed"/>');
  });
});

describe("formulaires", () => {
  it("imprimante réseau : adresse obligatoire", () => {
    expect(schemaImprimante.safeParse({ nom: "Caisse", connexion: "reseau" }).success).toBe(false);
    const ok = schemaImprimante.parse({
      nom: "Caisse",
      connexion: "reseau",
      adresseIp: "192.168.1.50",
      largeurMm: "58",
    });
    expect(ok.largeurMm).toBe(58);
    expect(ok.port).toBe(9100);
  });
  it("imprimante USB : nom partagé obligatoire", () => {
    expect(schemaImprimante.safeParse({ nom: "USB", connexion: "usb" }).success).toBe(false);
    expect(
      schemaImprimante.safeParse({ nom: "USB", connexion: "usb", nomSysteme: "EPSON" }).success,
    ).toBe(true);
  });
  it("règle : destination poste ou catégorie", () => {
    const id = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
    const r = schemaRegleImpression.parse({
      imprimanteId: id,
      document: "ticket_preparation",
      destination: `poste:${id}`,
      copies: "2",
    });
    expect(r).toMatchObject({ posteId: id, categorieId: null, copies: 2 });
  });
});

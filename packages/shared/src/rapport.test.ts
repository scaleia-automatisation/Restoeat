import { describe, expect, it } from "vitest";
import { lienWhatsapp, texteChiffreDuJour, type ChiffreDuJour } from "./rapport";

const chiffre: ChiffreDuJour = {
  restaurant: "Chez Awa",
  jour: "2026-12-08",
  devise: "XOF",
  total: 12000,
  commandes: 5,
  impayees: 1,
  moyens: [
    { libelle: "Espèces", total: 9000 },
    { libelle: "Wave", total: 3000 },
  ],
  sessions: [
    { caisse: "Caisse 1", employe: "Éric", total: 6000, ecart: -500, fermee: true },
    { caisse: "Caisse 1", employe: "Léa", total: 3000, ecart: null, fermee: false },
    { caisse: "Caisse 2", employe: "Awa", total: 3000, ecart: 0, fermee: true },
  ],
};

describe("chiffre du jour", () => {
  it("caisse globale : total, commandes, moyens et caisses", () => {
    const texte = texteChiffreDuJour(chiffre);
    expect(texte).toContain("Chez Awa - caisse globale du 08/12/2026");
    expect(texte).toContain("Chiffre d'affaires encaissé : 12 000 FCFA");
    expect(texte).toContain("Commandes : 5 (dont 1 non payée(s))");
    expect(texte).toContain("- Wave : 3 000 FCFA");
    expect(texte).toContain("- Caisse 1 (Éric) : 6 000 FCFA, écart -500 FCFA");
    expect(texte).toContain("- Caisse 1 (Léa) : 3 000 FCFA, pas encore clôturée");
    expect(texte).toContain("- Caisse 2 (Awa) : 3 000 FCFA, aucun écart");
  });

  it("une seule caisse", () => {
    const texte = texteChiffreDuJour({ ...chiffre, caisse: "Caisse 2" });
    expect(texte).toContain("caisse « Caisse 2 »");
    expect(texte).toContain("Chiffre d'affaires encaissé : 3 000 FCFA");
    expect(texte).not.toContain("Éric");
  });

  it("lien WhatsApp avec le message", () => {
    expect(lienWhatsapp("+221 77 000 00 00", "Bonjour & merci")).toBe(
      "https://wa.me/221770000000?text=Bonjour%20%26%20merci",
    );
  });
});

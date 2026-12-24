import { describe, expect, it } from "vitest";
import {
  choisirVoix,
  lireSonAlerte,
  phraseSonnerie,
  reserverAnnonce,
  SANS_REPETITION_MS,
  texteSonnerie,
  type CommandeSonnee,
} from "./son-alerte";

const commande = (numero: string, reste: Partial<CommandeSonnee> = {}): CommandeSonnee => ({
  id: `c${numero}`,
  numero,
  mode: "sur_place",
  ...reste,
});

describe("son des alertes", () => {
  it("garde le bip par défaut", () => {
    expect(lireSonAlerte(null)).toBe("bip");
    expect(lireSonAlerte("n'importe quoi")).toBe("bip");
    expect(lireSonAlerte("voix")).toBe("voix");
    expect(lireSonAlerte("aucun")).toBe("aucun");
  });

  it("dit quelle commande arrive", () => {
    const une = {
      nature: "nouvelle" as const,
      commandes: [commande("S12", { emplacement: "Table 4", origine: "qr_code" })],
    };
    expect(phraseSonnerie(une)).toBe("Nouvelle commande numéro esse 12, sur place, Table 4.");
    expect(texteSonnerie(une)).toBe("Nouvelle commande : n° S12 · Sur place · Table 4 · QR code");
    const enLigne = {
      nature: "nouvelle" as const,
      commandes: [commande("E3", { mode: "click_collect", origine: "marketplace" })],
    };
    expect(phraseSonnerie(enLigne)).toBe("Nouvelle commande numéro E 3, à emporter.");
    expect(texteSonnerie(enLigne)).toBe("Nouvelle commande : n° E3 · À emporter · en ligne");
  });

  it("regroupe plusieurs commandes et distingue les commandes prêtes", () => {
    const commandes = [commande("S1"), commande("L2")];
    expect(phraseSonnerie({ nature: "nouvelle", commandes })).toBe("2 nouvelles commandes.");
    expect(texteSonnerie({ nature: "nouvelle", commandes })).toBe(
      "2 nouvelles commandes : n° S1, n° L2",
    );
  });

  it("dit le mode d'une commande prête", () => {
    const prete = (numero: string, mode: CommandeSonnee["mode"]) =>
      phraseSonnerie({ nature: "prete", commandes: [commande(numero, { mode })] });
    expect(prete("S12", "sur_place")).toBe("Commande numéro esse 12 sur place prête.");
    expect(prete("E12", "emporter")).toBe("Commande numéro E 12 à emporter prête.");
    expect(prete("E3", "click_collect")).toBe("Commande numéro E 3 à emporter prête.");
    expect(prete("L12", "livraison")).toBe("Commande numéro elle 12 en livraison prête.");
  });

  it("choisit une voix française, installée de préférence", () => {
    const anglaise = { lang: "en-US", localService: true };
    const distante = { lang: "fr-FR", localService: false };
    const installee = { lang: "fr_FR", localService: true };
    expect(choisirVoix([anglaise, distante, installee])).toBe(installee);
    expect(choisirVoix([anglaise, distante])).toBe(distante);
    expect(choisirVoix([anglaise])).toBeUndefined();
  });

  it("n'annonce qu'une fois la même commande sur un appareil", () => {
    const sonnerie = { nature: "nouvelle" as const, commandes: [commande("S1")] };
    const premier = reserverAnnonce({}, sonnerie, 1000);
    expect(premier.restantes).toHaveLength(1);
    expect(reserverAnnonce(premier.registre, sonnerie, 2000).restantes).toHaveLength(0);
    // La même commande, une fois prête, s'annonce à son tour.
    expect(
      reserverAnnonce(premier.registre, { ...sonnerie, nature: "prete" }, 2000).restantes,
    ).toHaveLength(1);
    expect(
      reserverAnnonce(premier.registre, sonnerie, 1000 + SANS_REPETITION_MS).restantes,
    ).toHaveLength(1);
  });
});

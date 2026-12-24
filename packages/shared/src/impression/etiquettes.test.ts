import { describe, expect, it } from "vitest";
import {
  encoderTspl,
  encoderWindows1252,
  encoderZpl,
  lignesEtiquette,
  type ContenuEtiquette,
} from "./etiquettes";
import { blocsEnTexte, rendreDocument, schemaImprimante } from "./rendu";

const etiquette: ContenuEtiquette = {
  document: "etiquette",
  numero: 20,
  numero_affiche: "E12",
  prenom: "Moussa",
  mode: "emporter",
  cree_le: "2026-12-08T12:30:00Z",
  fuseau: "Africa/Dakar",
  nom: "Jus de bissap",
  variante: "Grand",
  options: [{ nom: "Sans sucre" }, { nom: "Glaçons", quantite: 2 }],
  instructions: "Bien frais",
  rang: 2,
  total: 3,
};

describe("étiquettes", () => {
  it("porte le numéro, le prénom, le produit, les options et le rang", () => {
    const textes = lignesEtiquette(etiquette).map((l) => l.texte);
    expect(textes).toEqual([
      "N° E12 Moussa",
      "Jus de bissap (Grand)",
      "+ Sans sucre, 2 x Glaçons",
      "! Bien frais",
      "2/3 - À emporter - 12:30",
    ]);
    expect(lignesEtiquette(etiquette, true).at(-1)?.texte).toContain("DUPLICATA");
  });

  it("TSPL : format, page de code et impression", () => {
    const texte = String.fromCharCode(...encoderTspl(etiquette, { largeurMm: 50, hauteurMm: 30 }));
    expect(texte).toContain("SIZE 50 mm,30 mm");
    expect(texte).toContain("CODEPAGE 1252");
    expect(texte).toContain('TEXT 16,16,"4",0,1,1,"N° E12 Moussa"');
    expect(texte).toContain("\r\nPRINT 1,1");
    expect(texte.trimEnd().endsWith("PRINT 1,1")).toBe(true);
  });

  it("TSPL : ce qui dépasse de l'étiquette est coupé", () => {
    const petite = String.fromCharCode(...encoderTspl(etiquette, { largeurMm: 30, hauteurMm: 15 }));
    expect(petite).not.toContain("2/3");
  });

  it("ZPL : UTF-8 et caractères de commande neutralisés", () => {
    const octets = encoderZpl(
      { ...etiquette, instructions: "a^b~c" },
      { largeurMm: 50, hauteurMm: 40 },
    );
    const zpl = decodeURIComponent(
      Array.from(octets, (o) => `%${o.toString(16).padStart(2, "0")}`).join(""),
    );
    expect(zpl.startsWith("^XA\n^CI28\n^PW400\n^LL320")).toBe(true);
    expect(zpl).toContain("^FDN° E12 Moussa^FS");
    expect(zpl).toContain("^FDJus de bissap");
    expect(zpl).toContain("a b c");
    expect(zpl.endsWith("^XZ")).toBe(true);
  });

  it("Windows-1252 : accents et euro", () => {
    expect(encoderWindows1252("é€œ")).toEqual([0xe9, 0x80, 0x9c]);
  });

  it("aperçu identique au contenu", () => {
    const apercu = blocsEnTexte(rendreDocument(etiquette, { largeurMm: 58 }), 58);
    expect(apercu).toContain("Jus de bissap (Grand)");
  });

  it("imprimante d'étiquettes : langage et format validés", () => {
    const base = { nom: "Étiquettes", adresseIp: "192.168.1.60", usage: "etiquette" };
    expect(
      schemaImprimante.parse({ ...base, langage: "tspl", etiquetteLargeurMm: "58" }),
    ).toMatchObject({
      langage: "tspl",
      etiquetteLargeurMm: 58,
      etiquetteHauteurMm: 30,
    });
    expect(schemaImprimante.safeParse({ ...base, usage: "ticket", langage: "zpl" }).success).toBe(
      false,
    );
    expect(schemaImprimante.safeParse({ ...base, etiquetteLargeurMm: "500" }).success).toBe(false);
  });
});

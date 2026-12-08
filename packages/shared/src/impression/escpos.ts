import type { Bloc } from "./rendu";
import { colonnesPapier, couperTexte } from "./rendu";

/**
 * Encodage des blocs pour les imprimantes thermiques.
 * - ESC/POS (Epson, Star en émulation, la plupart des imprimantes 58/80 mm) : octets bruts,
 *   envoyés sur le port 9100 ou vers une imprimante partagée Windows.
 * - Epson ePOS-Print : XML envoyé en HTTP à l'imprimante.
 * Matériel réel non testé à ce stade (risque R4) : l'encodage suit la documentation Epson.
 */

const ESC = 0x1b;
const GS = 0x1d;

/** Page de code PC858 (Europe de l'Ouest avec €), sélectionnée par ESC t 19. */
const PC858: Record<string, number> = {
  Ç: 0x80,
  ü: 0x81,
  é: 0x82,
  â: 0x83,
  ä: 0x84,
  à: 0x85,
  å: 0x86,
  ç: 0x87,
  ê: 0x88,
  ë: 0x89,
  è: 0x8a,
  ï: 0x8b,
  î: 0x8c,
  ì: 0x8d,
  Ä: 0x8e,
  Å: 0x8f,
  É: 0x90,
  æ: 0x91,
  Æ: 0x92,
  ô: 0x93,
  ö: 0x94,
  ò: 0x95,
  û: 0x96,
  ù: 0x97,
  ÿ: 0x98,
  Ö: 0x99,
  Ü: 0x9a,
  ø: 0x9b,
  "£": 0x9c,
  Ø: 0x9d,
  á: 0xa0,
  í: 0xa1,
  ó: 0xa2,
  ú: 0xa3,
  ñ: 0xa4,
  Ñ: 0xa5,
  "°": 0xf8,
  "€": 0xd5,
  Â: 0xb6,
  À: 0xb7,
  Ê: 0xd2,
  Ë: 0xd3,
  È: 0xd4,
  Î: 0xd7,
  Ï: 0xd8,
  Ô: 0xe2,
  Û: 0xea,
  Ù: 0xeb,
  "«": 0xae,
  "»": 0xaf,
};

const REMPLACEMENTS: Record<string, string> = {
  " ": " ",
  " ": " ",
  "’": "'",
  "‘": "'",
  "“": '"',
  "”": '"',
  "–": "-",
  "—": "-",
  "…": "...",
  œ: "oe",
  Œ: "OE",
};

/** Texte → octets PC858 ; un caractère inconnu perd son accent, sinon devient « ? ». */
export function encoderTexte(t: string): number[] {
  const octets: number[] = [];
  for (const brut of t) {
    const c = REMPLACEMENTS[brut] ?? brut;
    for (const caractere of c) {
      const code = caractere.codePointAt(0) ?? 0x3f;
      if (code >= 0x20 && code < 0x7f) octets.push(code);
      else if (PC858[caractere] !== undefined) octets.push(PC858[caractere]);
      else {
        const sansAccent = caractere.normalize("NFD").replace(/[̀-ͯ]/g, "");
        const base = sansAccent.codePointAt(0) ?? 0x3f;
        octets.push(sansAccent.length > 0 && base >= 0x20 && base < 0x7f ? base : 0x3f);
      }
    }
  }
  return octets;
}

const ALIGNEMENTS = { gauche: 0, centre: 1, droite: 2 } as const;

/** Blocs → commandes ESC/POS prêtes à envoyer telles quelles à l'imprimante. */
export function encoderEscPos(blocs: Bloc[], largeurMm: number): Uint8Array {
  const largeur = colonnesPapier(largeurMm);
  const sortie: number[] = [ESC, 0x40, ESC, 0x74, 19];
  for (const b of blocs) {
    if (b.type === "separateur") {
      sortie.push(...encoderTexte("-".repeat(largeur)), 0x0a);
    } else if (b.type === "avance") {
      sortie.push(ESC, 0x64, Math.min(255, Math.max(0, b.lignes)));
    } else if (b.type === "coupe") {
      // GS V 66 n : avance jusqu'à la lame puis coupe partielle.
      sortie.push(GS, 0x56, 66, 0);
    } else {
      sortie.push(ESC, 0x61, ALIGNEMENTS[b.alignement ?? "gauche"]);
      sortie.push(ESC, 0x45, b.gras ? 1 : 0);
      sortie.push(GS, 0x21, b.double ? 0x11 : 0x00);
      const utile = b.double ? Math.floor(largeur / 2) : largeur;
      for (const ligne of couperTexte(b.texte, utile)) sortie.push(...encoderTexte(ligne), 0x0a);
      sortie.push(ESC, 0x45, 0, GS, 0x21, 0, ESC, 0x61, 0);
    }
  }
  return Uint8Array.from(sortie);
}

function echapperXml(t: string): string {
  return t
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Blocs → enveloppe SOAP Epson ePOS-Print (POST http://<ip>/cgi-bin/epos/service.cgi). */
export function encoderEpos(blocs: Bloc[], largeurMm: number): string {
  const largeur = colonnesPapier(largeurMm);
  const corps: string[] = [];
  for (const b of blocs) {
    if (b.type === "separateur") corps.push(`<text>${"-".repeat(largeur)}&#10;</text>`);
    else if (b.type === "avance") corps.push(`<feed line="${Math.max(0, b.lignes)}"/>`);
    else if (b.type === "coupe") corps.push('<cut type="feed"/>');
    else {
      const align =
        b.alignement === "centre" ? "center" : b.alignement === "droite" ? "right" : "left";
      const taille = b.double ? 2 : 1;
      const utile = b.double ? Math.floor(largeur / 2) : largeur;
      const lignes = couperTexte(b.texte, utile).map(echapperXml).join("&#10;");
      corps.push(
        `<text align="${align}"/><text em="${b.gras ? "true" : "false"}"/>` +
          `<text width="${taille}" height="${taille}"/><text>${lignes}&#10;</text>`,
      );
    }
  }
  return (
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body>' +
    '<epos-print xmlns="http://www.epson-pos.com/schemas/2011/03/epos-print">' +
    '<text lang="fr"/>' +
    corps.join("") +
    "</epos-print></s:Body></s:Envelope>"
  );
}

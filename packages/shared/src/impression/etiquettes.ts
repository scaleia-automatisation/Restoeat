import { numeroCommande } from "../numero-commande";
import { couperTexte } from "./rendu";

/**
 * Étiquettes individuelles (B16, R15.6) : une par unité de produit.
 * Pilotes TSPL (TSC, Xprinter, la plupart des imprimantes d'étiquettes économiques) et ZPL (Zebra),
 * à 203 points par pouce (8 points par mm). Matériel réel non testé (risque R4).
 */
export interface ContenuEtiquette {
  document: "etiquette";
  restaurant?: string;
  fuseau?: string;
  numero: number;
  numero_affiche?: string | null;
  mode?: string;
  emplacement?: string | null;
  prenom?: string | null;
  cree_le?: string;
  nom: string;
  variante?: string | null;
  options?: { nom: string; quantite?: number }[];
  instructions?: string | null;
  rang: number;
  total: number;
}

export interface FormatEtiquette {
  largeurMm: number;
  hauteurMm: number;
  duplicata?: boolean;
}

const MODES: Record<string, string> = {
  sur_place: "Sur place",
  emporter: "À emporter",
  click_collect: "À emporter",
  livraison: "Livraison",
};

const POINTS_PAR_MM = 8;

/** Lignes d'une étiquette, la première en grand. */
export function lignesEtiquette(
  contenu: ContenuEtiquette,
  duplicata = false,
): {
  texte: string;
  grand?: boolean;
}[] {
  const heure = contenu.cree_le
    ? new Intl.DateTimeFormat("fr-FR", {
        timeZone: contenu.fuseau || "UTC",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(contenu.cree_le))
    : "";
  const options = (contenu.options ?? [])
    .map((o) => (o.quantite && o.quantite > 1 ? `${o.quantite} x ${o.nom}` : o.nom))
    .join(", ");
  return [
    {
      texte: `N° ${numeroCommande(contenu)}${contenu.prenom ? ` ${contenu.prenom}` : ""}`,
      grand: true,
    },
    { texte: `${contenu.nom}${contenu.variante ? ` (${contenu.variante})` : ""}`, grand: true },
    ...(options ? [{ texte: `+ ${options}` }] : []),
    ...(contenu.instructions ? [{ texte: `! ${contenu.instructions}` }] : []),
    {
      texte: [
        `${contenu.rang}/${contenu.total}`,
        contenu.mode ? (MODES[contenu.mode] ?? contenu.mode) : "",
        contenu.emplacement ?? "",
        heure,
        duplicata ? "DUPLICATA" : "",
      ]
        .filter(Boolean)
        .join(" - "),
    },
  ];
}

/** Texte → Windows-1252 (page de code des imprimantes TSPL réglées en CODEPAGE 1252). */
export function encoderWindows1252(texte: string): number[] {
  const speciaux: Record<string, number> = {
    "€": 0x80,
    œ: 0x9c,
    Œ: 0x8c,
    "’": 0x27,
    "–": 0x2d,
    "—": 0x2d,
  };
  const octets: number[] = [];
  for (const caractere of texte.replace(/[\u00a0\u202f]/g, " ")) {
    const code = caractere.codePointAt(0) ?? 0x3f;
    if (speciaux[caractere] !== undefined) octets.push(speciaux[caractere]);
    else if (
      code === 0x0a ||
      code === 0x0d ||
      (code >= 0x20 && code < 0x7f) ||
      (code >= 0xa0 && code <= 0xff)
    )
      octets.push(code);
    else {
      const base = caractere.normalize("NFD").codePointAt(0) ?? 0x3f;
      octets.push(base >= 0x20 && base < 0x7f ? base : 0x3f);
    }
  }
  return octets;
}

function placer(
  contenu: ContenuEtiquette,
  format: FormatEtiquette,
  largeurCaractere: (grand: boolean) => number,
  hauteurLigne: (grand: boolean) => number,
): { x: number; y: number; texte: string; grand: boolean }[] {
  const marge = 2 * POINTS_PAR_MM;
  const largeurPoints = format.largeurMm * POINTS_PAR_MM - 2 * marge;
  const hauteurPoints = format.hauteurMm * POINTS_PAR_MM - marge;
  const sortie: { x: number; y: number; texte: string; grand: boolean }[] = [];
  let y = marge;
  for (const ligne of lignesEtiquette(contenu, format.duplicata)) {
    const grand = ligne.grand ?? false;
    const colonnes = Math.max(4, Math.floor(largeurPoints / largeurCaractere(grand)));
    for (const morceau of couperTexte(ligne.texte, colonnes)) {
      // Ce qui ne tient pas sur l'étiquette est coupé plutôt que de déborder sur la suivante.
      if (y + hauteurLigne(grand) > hauteurPoints) return sortie;
      sortie.push({ x: marge, y, texte: morceau, grand });
      y += hauteurLigne(grand) + 4;
    }
  }
  return sortie;
}

function encoderUtf8(texte: string): number[] {
  const octets: number[] = [];
  for (const caractere of texte) {
    const code = caractere.codePointAt(0) ?? 0x3f;
    if (code < 0x80) octets.push(code);
    else if (code < 0x800) octets.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000)
      octets.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    else
      octets.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
  }
  return octets;
}

/** TSPL : police 4 (24 x 32 points) pour les lignes en grand, police 2 (12 x 20) sinon. */
export function encoderTspl(contenu: ContenuEtiquette, format: FormatEtiquette): Uint8Array {
  const echapper = (t: string) => t.replace(/"/g, "'");
  const lignes = [
    `SIZE ${format.largeurMm} mm,${format.hauteurMm} mm`,
    "GAP 2 mm,0 mm",
    "DIRECTION 1",
    "CODEPAGE 1252",
    "CLS",
    ...placer(
      contenu,
      format,
      (grand) => (grand ? 24 : 12),
      (grand) => (grand ? 32 : 20),
    ).map(
      ({ x, y, texte, grand }) => `TEXT ${x},${y},"${grand ? 4 : 2}",0,1,1,"${echapper(texte)}"`,
    ),
    "PRINT 1,1",
    "",
  ];
  return Uint8Array.from(encoderWindows1252(lignes.join("\r\n")));
}

/** ZPL : police 0 vectorielle, textes en UTF-8 (^CI28). */
export function encoderZpl(contenu: ContenuEtiquette, format: FormatEtiquette): Uint8Array {
  const echapper = (t: string) => t.replace(/[\^~]/g, " ");
  const champs = placer(
    contenu,
    format,
    (grand) => (grand ? 20 : 14),
    (grand) => (grand ? 36 : 24),
  ).map(
    ({ x, y, texte, grand }) =>
      `^FO${x},${y}^A0N,${grand ? 36 : 24},${grand ? 30 : 20}^FD${echapper(texte)}^FS`,
  );
  const zpl = [
    "^XA",
    "^CI28",
    `^PW${format.largeurMm * POINTS_PAR_MM}`,
    `^LL${format.hauteurMm * POINTS_PAR_MM}`,
    ...champs,
    "^XZ",
  ].join("\n");
  return Uint8Array.from(encoderUtf8(zpl));
}

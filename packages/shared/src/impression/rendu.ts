import { z } from "zod";
import { detailRemise } from "../schemas/fidelite";
import { estDevise, formaterMontant, type Devise } from "../argent";
import { numeroCommande } from "../numero-commande";
import { lignesEtiquette, type ContenuEtiquette } from "./etiquettes";

/**
 * Rendu des documents d'impression (B15, R15.3).
 * La base fige le contenu (jsonb) ; ce module le transforme en blocs de texte,
 * que le Print Bridge encode ensuite (ESC/POS, ePOS) et que l'espace restaurant affiche en aperçu.
 * Le même rendu sert partout : ce qui est vu à l'écran est ce qui sort sur papier.
 */

export const USAGES_IMPRIMANTE = [
  { valeur: "ticket", libelle: "Tickets" },
  { valeur: "etiquette", libelle: "Étiquettes" },
] as const;

export const CONNEXIONS_IMPRIMANTE = [
  { valeur: "reseau", libelle: "Réseau (Ethernet ou Wi-Fi, port 9100)" },
  { valeur: "usb", libelle: "USB (imprimante partagée sous Windows)" },
  { valeur: "epos", libelle: "Epson ePOS (réseau, via HTTP)" },
] as const;

export const LANGAGES_IMPRIMANTE = [
  { valeur: "escpos", libelle: "ESC/POS (tickets, la plupart des modèles)" },
  { valeur: "tspl", libelle: "TSPL (étiquettes TSC, Xprinter…)" },
  { valeur: "zpl", libelle: "ZPL (étiquettes Zebra)" },
] as const;

export const DOCUMENTS_IMPRESSION = {
  ticket_client: "Bon de commande client",
  ticket_preparation: "Ticket de préparation",
  ticket_caisse: "Ticket de caisse",
  etiquette: "Étiquette",
  test: "Impression de test",
} as const;

export type DocumentImpression = keyof typeof DOCUMENTS_IMPRESSION;

export const DECLENCHEURS_IMPRESSION = [
  { valeur: "commande_validee", libelle: "Quand la commande part en préparation" },
  { valeur: "commande_payee", libelle: "Quand la commande est payée" },
] as const;

export const STATUTS_IMPRESSION = {
  en_attente: "En attente",
  reserve: "En cours",
  imprime: "Imprimé",
  erreur: "Erreur",
  a_verifier: "À vérifier",
  annule: "Annulé",
} as const;

const LIBELLES_MODE: Record<string, string> = {
  sur_place: "Sur place",
  emporter: "À emporter",
  click_collect: "À emporter",
  livraison: "Livraison",
};

/** Nombre de caractères par ligne selon la largeur du papier (police A). */
export function colonnesPapier(largeurMm: number): number {
  return largeurMm <= 58 ? 32 : 48;
}

// ---------------------------------------------------------------------------
// Formulaire d'imprimante et de règle
// ---------------------------------------------------------------------------
const texteFacultatif = (maximum: number) =>
  z.string().trim().max(maximum, `${maximum} caractères au maximum.`).optional().default("");

export const schemaImprimante = z
  .object({
    nom: z
      .string()
      .trim()
      .min(1, "Donnez un nom à l'imprimante.")
      .max(40, "40 caractères au maximum."),
    usage: z.enum(["ticket", "etiquette"]).default("ticket"),
    connexion: z.enum(["reseau", "usb", "epos"]).default("reseau"),
    adresseIp: texteFacultatif(100).refine((v) => v === "" || /^[A-Za-z0-9.:-]+$/.test(v), {
      message: "Adresse invalide (ex. 192.168.1.50).",
    }),
    port: z.coerce
      .number()
      .int()
      .min(1, "Port invalide.")
      .max(65535, "Port invalide.")
      .default(9100),
    nomSysteme: texteFacultatif(100),
    largeurMm: z.coerce
      .number()
      .pipe(z.union([z.literal(58), z.literal(80)]))
      .default(80),
    langage: z.enum(["escpos", "tspl", "zpl"]).default("escpos"),
    etiquetteLargeurMm: z.coerce
      .number()
      .int()
      .min(20, "Largeur d'étiquette : 20 à 120 mm.")
      .max(120, "Largeur d'étiquette : 20 à 120 mm.")
      .default(50),
    etiquetteHauteurMm: z.coerce
      .number()
      .int()
      .min(15, "Hauteur d'étiquette : 15 à 200 mm.")
      .max(200, "Hauteur d'étiquette : 15 à 200 mm.")
      .default(30),
    impressionAuto: z.boolean().default(true),
  })
  .superRefine((v, ctx) => {
    if (v.connexion === "usb" && v.nomSysteme === "") {
      ctx.addIssue({
        code: "custom",
        path: ["nomSysteme"],
        message: "Indiquez le nom de l'imprimante partagée.",
      });
    }
    if (v.usage === "ticket" && v.langage !== "escpos") {
      ctx.addIssue({
        code: "custom",
        path: ["langage"],
        message: "Les tickets s'impriment en ESC/POS.",
      });
    }
    if (v.connexion === "epos" && v.langage !== "escpos") {
      ctx.addIssue({
        code: "custom",
        path: ["langage"],
        message: "ePOS n'existe que pour les imprimantes Epson ESC/POS.",
      });
    }
    if (v.connexion !== "usb" && v.adresseIp === "") {
      ctx.addIssue({
        code: "custom",
        path: ["adresseIp"],
        message: "Indiquez l'adresse IP de l'imprimante.",
      });
    }
  });

export const schemaRegleImpression = z
  .object({
    imprimanteId: z.uuid("Choisissez une imprimante."),
    document: z.enum(
      ["ticket_client", "ticket_preparation", "etiquette"],
      "Choisissez le document.",
    ),
    declencheur: z.enum(["commande_validee", "commande_payee"]).default("commande_validee"),
    destination: z.string().default(""),
    copies: z.coerce
      .number()
      .int()
      .min(1, "Au moins 1 exemplaire.")
      .max(5, "5 exemplaires au maximum.")
      .default(1),
  })
  .transform((v) => {
    const [type, id] = v.destination.split(":");
    return {
      ...v,
      posteId: type === "poste" && id ? id : null,
      categorieId: type === "categorie" && id ? id : null,
    };
  });

// ---------------------------------------------------------------------------
// Contenus figés en base
// ---------------------------------------------------------------------------
interface OptionImprimee {
  nom: string;
  quantite?: number;
  prix_supplement?: number;
}

interface LigneBon {
  quantite: number;
  nom: string;
  variante?: string | null;
  instructions?: string | null;
  prix?: number | null;
  options?: OptionImprimee[];
}

export interface ContenuBon {
  document: "ticket_client" | "ticket_preparation";
  restaurant: string;
  fuseau?: string;
  devise?: string;
  numero: number;
  /** « L12 » : absent des travaux créés avant cette numérotation. */
  numero_affiche?: string | null;
  mode?: string;
  emplacement?: string | null;
  prenom?: string | null;
  nom?: string | null;
  /** Livraison ou retrait : pour rappeler le client. */
  telephone?: string | null;
  instructions?: string | null;
  cree_le?: string;
  /** Heure de retrait ou de livraison demandée (R8.11). */
  pour_le?: string | null;
  poste?: string | null;
  total?: number | null;
  /** Remise déjà déduite du total ; avec un code promo (R9.19), son code et son pourcentage. */
  remise?: number | null;
  code_promo?: string | null;
  code_promo_pourcentage?: number | null;
  /** Part de la remise due aux points de fidélité (R16.7). */
  remise_points?: number | null;
  points_utilises?: number | null;
  carte_fidelite?: string | null;
  /** Commande de la borne : le client paie au comptoir (R17.23). */
  paiement_prevu?: "comptoir" | "carte" | null;
  /** Livraison (B19) : adresse, indications, téléphone du client, frais (bon client). */
  livraison?: {
    adresse?: string | null;
    indications?: string | null;
    telephone?: string | null;
    frais?: number | null;
  } | null;
  lignes: LigneBon[];
}

export interface ContenuTest {
  document: "test";
  restaurant?: string;
  imprimante?: string;
  largeur_mm?: number;
  cree_le?: string;
}

export interface ContenuTicketCaisse {
  document: "ticket_caisse";
  numero_ticket: number;
  devise: string;
  ticket: {
    restaurant?: {
      nom?: string;
      raison_sociale?: string | null;
      adresse?: string | null;
      code_postal?: string | null;
      ville?: string | null;
      telephone?: string | null;
      numero_entreprise?: string | null;
      numero_tva?: string | null;
      fuseau_horaire?: string;
    };
    commande?: {
      numero?: number;
      numero_affiche?: string | null;
      mode?: string;
      emplacement?: string | null;
      cree_le?: string;
    };
    lignes?: (LigneBon & { prix_unitaire?: number })[];
    total?: number;
    remise?: number;
    code_promo?: string | null;
    code_promo_pourcentage?: number | null;
    remise_points?: number | null;
    points_utilises?: number | null;
    carte_fidelite?: string | null;
    points?: { solde: number; gagnes: number } | null;
    a_payer?: number;
    tva?: { taux_pdm: number; base_ttc: number; tva: number }[];
    paiements?: { moyen: string; montant: number; recu?: number | null; rendu?: number | null }[];
  };
}

export type ContenuImpression = ContenuBon | ContenuTest | ContenuTicketCaisse | ContenuEtiquette;

// ---------------------------------------------------------------------------
// Blocs de rendu
// ---------------------------------------------------------------------------
export type Alignement = "gauche" | "centre" | "droite";

export type Bloc =
  | { type: "texte"; texte: string; gras?: boolean; double?: boolean; alignement?: Alignement }
  | { type: "separateur" }
  | { type: "avance"; lignes: number }
  | { type: "coupe" };

function texte(
  t: string,
  options: Omit<Extract<Bloc, { type: "texte" }>, "type" | "texte"> = {},
): Bloc {
  return { type: "texte", texte: t, ...options };
}

/** Découpe un texte en lignes d'au plus `largeur` caractères, sans couper les mots quand c'est possible. */
export function couperTexte(t: string, largeur: number): string[] {
  const lignes: string[] = [];
  for (const paragraphe of t.split(/\r?\n/)) {
    let courante = "";
    for (const mot of paragraphe.split(/\s+/).filter(Boolean)) {
      let reste = mot;
      while (reste.length > largeur) {
        if (courante) {
          lignes.push(courante);
          courante = "";
        }
        lignes.push(reste.slice(0, largeur));
        reste = reste.slice(largeur);
      }
      if (!courante) courante = reste;
      else if (courante.length + 1 + reste.length <= largeur) courante += ` ${reste}`;
      else {
        lignes.push(courante);
        courante = reste;
      }
    }
    lignes.push(courante);
  }
  return lignes;
}

/** « 2 x Burger ........ 6 000 FCFA » : libellé à gauche, montant à droite. */
export function ligneDeuxColonnes(gauche: string, droite: string, largeur: number): string[] {
  const place = largeur - droite.length - 1;
  if (place < 4) return [...couperTexte(gauche, largeur), droite.padStart(largeur)];
  const morceaux = couperTexte(gauche, place);
  const derniere = morceaux.pop() ?? "";
  return [...morceaux, `${derniere.padEnd(place)} ${droite}`];
}

function montant(valeur: number, devise: Devise): string {
  // Les imprimantes ne connaissent pas les espaces insécables fines.
  return formaterMontant(valeur, devise).replace(/[\u00a0\u202f]/g, " ");
}

function dateHeure(iso: string | undefined, fuseau: string | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: fuseau || "UTC",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function deviseOuDefaut(devise: string | undefined): Devise {
  return devise && estDevise(devise) ? devise : "EUR";
}

function enTeteDuplicata(duplicata: boolean): Bloc[] {
  return duplicata
    ? [texte("** DUPLICATA **", { gras: true, double: true, alignement: "centre" })]
    : [];
}

/** Remise et points de fidélité, un montant par ligne. */
function lignesRemise(
  c: Pick<
    ContenuBon,
    "remise" | "code_promo" | "code_promo_pourcentage" | "remise_points" | "points_utilises"
  >,
  devise: Devise,
  largeur: number,
): Bloc[] {
  return detailRemise({
    remise: c.remise,
    codePromo: c.code_promo,
    pourcentage: c.code_promo_pourcentage,
    remisePoints: c.remise_points,
    pointsUtilises: c.points_utilises,
  }).flatMap((l) =>
    ligneDeuxColonnes(l.libelle, `-${montant(l.montant, devise)}`, largeur).map((t) => texte(t)),
  );
}

function rendreBon(c: ContenuBon, largeur: number, duplicata: boolean): Bloc[] {
  const blocs: Bloc[] = [...enTeteDuplicata(duplicata)];
  const devise = deviseOuDefaut(c.devise);
  const client = c.document === "ticket_client";
  if (client) blocs.push(texte(c.restaurant, { gras: true, alignement: "centre" }));
  if (c.poste) blocs.push(texte(c.poste.toUpperCase(), { gras: true, alignement: "centre" }));
  blocs.push(texte(`N° ${numeroCommande(c)}`, { gras: true, double: true, alignement: "centre" }));
  const mode = c.mode ? (LIBELLES_MODE[c.mode] ?? c.mode) : "";
  blocs.push(
    texte([mode, c.emplacement].filter(Boolean).join(" - "), { gras: true, alignement: "centre" }),
  );
  const nomClient = [c.prenom, c.nom].filter(Boolean).join(" ");
  if (nomClient) {
    for (const t of couperTexte(nomClient, largeur)) blocs.push(texte(t, { alignement: "centre" }));
  }
  // En livraison, le téléphone est imprimé avec l'adresse.
  if (c.telephone && !c.livraison?.adresse) {
    blocs.push(texte(`Tél. ${c.telephone}`, { alignement: "centre" }));
  }
  blocs.push(texte(dateHeure(c.cree_le, c.fuseau), { alignement: "centre" }));
  if (c.pour_le) {
    const quoi =
      c.mode === "livraison" ? "LIVRAISON" : c.mode === "sur_place" ? "PRÉVUE" : "RETRAIT";
    blocs.push(
      texte(`${quoi} : ${dateHeure(c.pour_le, c.fuseau)}`, { gras: true, alignement: "centre" }),
    );
  }
  if (c.livraison?.adresse) {
    blocs.push({ type: "separateur" });
    for (const t of couperTexte(`Livraison : ${c.livraison.adresse}`, largeur))
      blocs.push(texte(t, { gras: true }));
    if (c.livraison.indications) {
      for (const t of couperTexte(c.livraison.indications, largeur)) blocs.push(texte(t));
    }
    if (c.livraison.telephone) blocs.push(texte(`Tél. ${c.livraison.telephone}`));
  }
  blocs.push({ type: "separateur" });
  for (const l of c.lignes) {
    const libelle = `${l.quantite} x ${l.nom}${l.variante ? ` (${l.variante})` : ""}`;
    // En cuisine, les produits sont imprimés en grand (double largeur sur 80 mm).
    const double = !client && largeur >= 48;
    const lignes =
      client && typeof l.prix === "number"
        ? ligneDeuxColonnes(libelle, montant(l.prix, devise), largeur)
        : couperTexte(libelle, double ? Math.floor(largeur / 2) : largeur);
    for (const t of lignes) blocs.push(texte(t, { gras: !client, double }));
    for (const o of l.options ?? []) {
      const q = o.quantite && o.quantite > 1 ? `${o.quantite} x ` : "";
      for (const t of couperTexte(`  + ${q}${o.nom}`, largeur)) blocs.push(texte(t));
    }
    if (l.instructions) {
      for (const t of couperTexte(`  ! ${l.instructions}`, largeur))
        blocs.push(texte(t, { gras: true }));
    }
  }
  if (c.instructions) {
    blocs.push({ type: "separateur" });
    for (const t of couperTexte(`Note : ${c.instructions}`, largeur))
      blocs.push(texte(t, { gras: true }));
  }
  if (client && typeof c.total === "number") {
    blocs.push({ type: "separateur" });
    if (c.livraison?.frais) {
      for (const t of ligneDeuxColonnes("Livraison", montant(c.livraison.frais, devise), largeur)) {
        blocs.push(texte(t));
      }
    }
    blocs.push(...lignesRemise(c, devise, largeur));
    for (const t of ligneDeuxColonnes("TOTAL", montant(c.total, devise), largeur)) {
      blocs.push(texte(t, { gras: true }));
    }
    if (c.carte_fidelite) blocs.push(texte(`Carte de fidélité : ${c.carte_fidelite}`));
    if (c.paiement_prevu) {
      blocs.push({ type: "separateur" });
      blocs.push(texte("À PAYER AU COMPTOIR", { gras: true, alignement: "centre" }));
      if (c.paiement_prevu === "carte") {
        blocs.push(texte("Par carte bancaire", { alignement: "centre" }));
      }
    }
    blocs.push(texte("Ce bon n'est pas un ticket de caisse.", { alignement: "centre" }));
  }
  return blocs;
}

function rendreTest(c: ContenuTest, largeur: number): Bloc[] {
  return [
    texte("RESTOEAT", { gras: true, double: true, alignement: "centre" }),
    texte("Impression de test", { gras: true, alignement: "centre" }),
    { type: "separateur" },
    texte(`Restaurant : ${c.restaurant ?? ""}`),
    texte(`Imprimante : ${c.imprimante ?? ""}`),
    texte(`Papier : ${c.largeur_mm ?? 80} mm (${largeur} caractères)`),
    texte(dateHeure(c.cree_le, undefined) + " (UTC)"),
    { type: "separateur" },
    texte("Accents : é è ê à ç ô û ù €"),
    texte("Si vous lisez ce texte, tout fonctionne.", { alignement: "centre" }),
  ];
}

function rendreTicketCaisse(c: ContenuTicketCaisse, largeur: number, duplicata: boolean): Bloc[] {
  const devise = deviseOuDefaut(c.devise);
  const t = c.ticket;
  const r = t.restaurant ?? {};
  const blocs: Bloc[] = [...enTeteDuplicata(duplicata)];
  blocs.push(texte(r.nom ?? "", { gras: true, double: true, alignement: "centre" }));
  for (const info of [
    r.raison_sociale,
    r.adresse,
    [r.code_postal, r.ville].filter(Boolean).join(" "),
    r.telephone ? `Tél. ${r.telephone}` : null,
    r.numero_entreprise ? `N° entreprise ${r.numero_entreprise}` : null,
    r.numero_tva ? `TVA ${r.numero_tva}` : null,
  ]) {
    if (info)
      for (const l of couperTexte(info, largeur)) blocs.push(texte(l, { alignement: "centre" }));
  }
  blocs.push({ type: "separateur" });
  blocs.push(texte(`Ticket n° ${c.numero_ticket}`, { gras: true }));
  if (t.commande?.numero) {
    const mode = t.commande.mode ? (LIBELLES_MODE[t.commande.mode] ?? t.commande.mode) : "";
    blocs.push(
      texte(
        `Commande n° ${t.commande.numero_affiche ?? t.commande.numero}${mode ? ` - ${mode}` : ""}`,
      ),
    );
  }
  blocs.push(texte(dateHeure(t.commande?.cree_le, r.fuseau_horaire)));
  blocs.push({ type: "separateur" });
  for (const l of t.lignes ?? []) {
    // Le prix unitaire figé inclut déjà les suppléments des options.
    const unitaire = l.prix_unitaire ?? 0;
    const libelle = `${l.quantite} x ${l.nom}${l.variante ? ` (${l.variante})` : ""}`;
    for (const x of ligneDeuxColonnes(libelle, montant(unitaire * l.quantite, devise), largeur))
      blocs.push(texte(x));
    for (const o of l.options ?? [])
      for (const x of couperTexte(`  + ${o.nom}`, largeur)) blocs.push(texte(x));
  }
  blocs.push({ type: "separateur" });
  if (t.remise) {
    for (const x of ligneDeuxColonnes("Sous-total", montant(t.total ?? 0, devise), largeur))
      blocs.push(texte(x));
    blocs.push(...lignesRemise(t, devise, largeur));
  }
  for (const x of ligneDeuxColonnes(
    "TOTAL TTC",
    montant(t.a_payer ?? t.total ?? 0, devise),
    largeur,
  )) {
    blocs.push(texte(x, { gras: true }));
  }
  for (const tva of t.tva ?? []) {
    const taux = `${(tva.taux_pdm / 100).toLocaleString("fr-FR")} %`;
    for (const x of ligneDeuxColonnes(`dont TVA ${taux}`, montant(tva.tva, devise), largeur))
      blocs.push(texte(x));
  }
  if ((t.paiements ?? []).length > 0) blocs.push({ type: "separateur" });
  for (const p of t.paiements ?? []) {
    for (const x of ligneDeuxColonnes(p.moyen, montant(p.montant, devise), largeur))
      blocs.push(texte(x));
    if (p.rendu)
      for (const x of ligneDeuxColonnes("  Rendu", montant(p.rendu, devise), largeur))
        blocs.push(texte(x));
  }
  if (t.carte_fidelite) blocs.push(texte(`Carte de fidélité : ${t.carte_fidelite}`));
  if (t.points) {
    const gagnes = t.points.gagnes > 0 ? ` (+${t.points.gagnes})` : "";
    blocs.push(texte(`Points de fidélité : ${t.points.solde}${gagnes}`));
  }
  blocs.push({ type: "avance", lignes: 1 });
  blocs.push(texte("Merci de votre visite !", { alignement: "centre" }));
  return blocs;
}

/** Transforme un contenu figé en blocs prêts à imprimer (avance et coupe incluses). */
export function rendreDocument(
  contenu: ContenuImpression,
  options: { largeurMm: number; duplicata?: boolean },
): Bloc[] {
  const largeur = colonnesPapier(options.largeurMm);
  const duplicata = options.duplicata ?? false;
  let blocs: Bloc[];
  switch (contenu.document) {
    case "ticket_client":
    case "ticket_preparation":
      blocs = rendreBon(contenu, largeur, duplicata);
      break;
    case "ticket_caisse":
      blocs = rendreTicketCaisse(contenu, largeur, duplicata);
      break;
    case "test":
      blocs = rendreTest(contenu, largeur);
      break;
    case "etiquette":
      // Aperçu, ou imprimante d'étiquettes qui parle ESC/POS.
      blocs = lignesEtiquette(contenu, duplicata).map((l) =>
        texte(l.texte, { gras: l.grand ?? false }),
      );
      break;
    default:
      blocs = [texte("Document inconnu")];
  }
  return [
    ...blocs.filter((b) => b.type !== "texte" || b.texte !== ""),
    { type: "avance", lignes: 3 },
    { type: "coupe" },
  ];
}

/** Aperçu texte (écran, journaux) : exactement les lignes qui sortiront sur le papier. */
export function blocsEnTexte(blocs: Bloc[], largeurMm: number): string {
  const largeur = colonnesPapier(largeurMm);
  const lignes: string[] = [];
  for (const b of blocs) {
    if (b.type === "separateur") lignes.push("-".repeat(largeur));
    else if (b.type === "avance") for (let i = 0; i < b.lignes; i += 1) lignes.push("");
    else if (b.type === "texte") {
      const utile = b.double ? Math.floor(largeur / 2) : largeur;
      for (const l of couperTexte(b.texte, utile)) {
        if (b.alignement === "centre") {
          const marge = Math.max(0, Math.floor((utile - l.length) / 2));
          lignes.push((" ".repeat(marge) + l).trimEnd());
        } else if (b.alignement === "droite") lignes.push(l.padStart(utile));
        else lignes.push(l);
      }
    }
  }
  while (lignes.length > 0 && lignes[lignes.length - 1] === "") lignes.pop();
  return lignes.join("\n");
}

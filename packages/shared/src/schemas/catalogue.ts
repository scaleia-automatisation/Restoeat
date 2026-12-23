import { z } from "zod";
import { analyserMontant, type Devise } from "../argent";

/**
 * Taux de TVA en pour dix mille (1800 = 18 %, 1925 = 19,25 %).
 * Les valeurs proposées par pays sont un point de départ : le taux applicable aux restaurants
 * doit être confirmé par le comptable du restaurant (R5.4).
 */
export const TVA_PROPOSEE_PAR_PAYS: Record<string, number> = {
  SN: 1800,
  CI: 1800,
  ML: 1800,
  BF: 1800,
  BJ: 1800,
  TG: 1800,
  NE: 1900,
  GW: 1900,
  CM: 1925,
  GA: 1800,
  CG: 1890,
  TD: 1800,
  CF: 1900,
  GQ: 1500,
  MA: 1000,
};

export function tvaProposee(pays: string): number {
  return TVA_PROPOSEE_PAR_PAYS[pays.toUpperCase()] ?? 0;
}

/** « 18 », « 19,25 » ou « 5.5 » en pour dix mille ; null si la saisie n'est pas un taux valide. */
export function analyserTaux(saisie: string): number | null {
  const nettoyee = saisie.replace(/[\s%]/g, "").replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(nettoyee)) return null;
  const [entiere = "0", fraction = ""] = nettoyee.split(".");
  const valeur = Number(entiere) * 100 + Number(fraction.padEnd(2, "0"));
  return valeur <= 10000 ? valeur : null;
}

/** 1925 → « 19,25 » ; 1800 → « 18 ». */
export function formaterTaux(pdm: number): string {
  const entiere = Math.floor(pdm / 100);
  const fraction = pdm % 100;
  if (fraction === 0) return String(entiere);
  return `${entiere},${String(fraction).padStart(2, "0").replace(/0$/, "")}`;
}

const texteFacultatif = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `${max} caractères au maximum.`)
    .transform((valeur) => (valeur === "" ? null : valeur));

const minutesFacultatives = z
  .string()
  .trim()
  .regex(/^\d{0,3}$/, "Indiquez un nombre de minutes.")
  .transform((valeur) => (valeur === "" ? null : Number(valeur)))
  .refine((valeur) => valeur === null || valeur <= 600, "600 minutes au maximum.");

const caseCochee = z
  .union([z.literal("on"), z.literal("true"), z.literal("")])
  .optional()
  .transform((valeur) => valeur === "on" || valeur === "true");

export const schemaCategorie = z.object({
  nom: z.string().trim().min(1, "Le nom est obligatoire.").max(80, "80 caractères au maximum."),
  description: texteFacultatif(500),
  tempsPreparation: minutesFacultatives,
  actif: caseCochee,
});

/** Formulaire produit : le prix est saisi comme un humain l'écrit, dans la devise du restaurant. */
export function schemaProduit(devise: Devise) {
  return z.object({
    nom: z.string().trim().min(1, "Le nom est obligatoire.").max(120, "120 caractères au maximum."),
    description: texteFacultatif(1000),
    composition: texteFacultatif(500),
    categorieId: z
      .string()
      .trim()
      .transform((valeur) => (valeur === "" ? null : valeur))
      .pipe(z.uuid("Catégorie inconnue.").nullable()),
    prix: z
      .string()
      .trim()
      .min(1, "Indiquez le prix (0 si gratuit).")
      .transform((valeur, contexte) => {
        const montant = analyserMontant(valeur, devise);
        if (montant === null || montant < 0) {
          contexte.addIssue({ code: "custom", message: "Prix invalide." });
          return z.NEVER;
        }
        return montant;
      }),
    tvaSurPlace: z.string().transform((valeur, contexte) => {
      const taux = analyserTaux(valeur);
      if (taux === null) {
        contexte.addIssue({ code: "custom", message: "Taux invalide (ex. 18 ou 19,25)." });
        return z.NEVER;
      }
      return taux;
    }),
    tvaEmporter: z.string().transform((valeur, contexte) => {
      const taux = analyserTaux(valeur);
      if (taux === null) {
        contexte.addIssue({ code: "custom", message: "Taux invalide (ex. 18 ou 19,25)." });
        return z.NEVER;
      }
      return taux;
    }),
    tempsPreparation: minutesFacultatives,
    allergenes: z
      .string()
      .trim()
      .max(400, "400 caractères au maximum.")
      .transform((valeur) =>
        valeur
          .split(",")
          .map((allergene) => allergene.trim())
          .filter(Boolean)
          .slice(0, 20),
      ),
    // « Mettre en ligne » publie, « Retirer » dépublie ; « Enregistrer » ne change rien (R5.14).
    miseEnLigne: z.enum(["oui", "non"]).optional(),
    actif: caseCochee,
    imprimeEtiquette: caseCochee,
  });
}

/**
 * Images que le navigateur sait lire lui-même. Le serveur accepte aussi HEIC, TIFF et SVG : toutes
 * les images et tous les logos sont convertis en WebP avant d'être enregistrés.
 */
export const IMAGES_ACCEPTEES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/gif",
] as const;
export const TAILLE_MAX_IMAGE = 3 * 1024 * 1024;

const entierFacultatif = (max: number, message: string) =>
  z
    .string()
    .trim()
    .regex(/^\d{0,3}$/, message)
    .transform((valeur) => (valeur === "" ? null : Number(valeur)))
    .refine((valeur) => valeur === null || valeur <= max, message);

export const schemaEtape = z
  .object({
    titre: z
      .string()
      .trim()
      .min(1, "Le titre est obligatoire.")
      .max(80, "80 caractères au maximum."),
    description: z.string().trim().max(300, "300 caractères au maximum."),
    type: z.enum(["supplements", "composition"], "Type inconnu."),
    obligatoire: caseCochee,
    choixMin: entierFacultatif(50, "Entre 0 et 50."),
    choixMax: entierFacultatif(50, "Entre 1 et 50."),
  })
  .refine((etape) => etape.choixMax === null || etape.choixMax >= 1, {
    path: ["choixMax"],
    message: "Au moins 1, ou laissez vide pour ne pas limiter.",
  })
  .refine(
    (etape) =>
      etape.choixMax === null ||
      Math.max(etape.choixMin ?? 0, etape.obligatoire ? 1 : 0) <= etape.choixMax,
    { path: ["choixMax"], message: "Le maximum doit être au moins égal au minimum." },
  );

const entierLigne = (minimum: number, maximum: number) =>
  z
    .string()
    .trim()
    // Une case vidée vaut le minimum.
    .transform((valeur) => valeur || String(minimum))
    .pipe(z.string().regex(/^\d{1,3}$/, "Nombre entier."))
    .transform(Number)
    .refine((v) => v >= minimum && v <= maximum, `Entre ${minimum} et ${maximum}.`);

/** Une ligne d'étape : Prix, quantité servie (1), Nbre sup maxi, Prix supplément, Qté ajout sup (R5.11). */
export function schemaLigneEtape(devise: Devise) {
  const prix = z.string().transform((valeur, contexte) => {
    const montant = valeur.trim() === "" ? 0 : analyserMontant(valeur, devise);
    if (montant === null || montant < 0 || montant > 1_000_000_000) {
      contexte.addIssue({ code: "custom", message: "Prix invalide." });
      return z.NEVER;
    }
    return montant;
  });
  return z
    .object({
      id: z.uuid("Article inconnu."),
      prix,
      quantite: entierLigne(1, 20),
      nombreSup: entierLigne(0, 19),
      prixSup: prix,
      // 0 et 1 ont le même sens : Prix supplément s'ajoute dès le premier article.
      quantiteSup: entierLigne(0, 99).transform((seuil) => Math.max(1, seuil)),
    })
    .refine((ligne) => ligne.quantite + ligne.nombreSup <= 20, {
      path: ["nombreSup"],
      message: "Nbre sup maxi trop grand : 20 unités au maximum, article compris.",
    })
    .refine((ligne) => ligne.quantiteSup >= ligne.quantite, {
      path: ["quantiteSup"],
      message: "Qté ajout sup doit être au moins égale à la quantité servie.",
    });
}

/** Un choix d'étape : son supplément est saisi dans la devise du restaurant. */
export function schemaChoix(devise: Devise) {
  return z.object({
    nom: z.string().trim().min(1, "Le nom est obligatoire.").max(80, "80 caractères au maximum."),
    prixSupplement: z
      .string()
      .trim()
      .transform((valeur, contexte) => {
        if (valeur === "") return 0;
        const montant = analyserMontant(valeur, devise);
        if (montant === null || montant < 0) {
          contexte.addIssue({ code: "custom", message: "Prix invalide." });
          return z.NEVER;
        }
        return montant;
      }),
    quantiteMax: z
      .string()
      .trim()
      .transform((valeur) => (valeur === "" ? 1 : Number(valeur)))
      .pipe(z.number().int("Nombre entier.").min(1, "Au moins 1.").max(20, "20 au maximum.")),
    produitLieId: z
      .string()
      .trim()
      .transform((valeur) => (valeur === "" ? null : valeur))
      .pipe(z.uuid("Produit inconnu.").nullable()),
  });
}

export function schemaVariante(devise: Devise) {
  return z.object({
    nom: z.string().trim().min(1, "Le nom est obligatoire.").max(60, "60 caractères au maximum."),
    prix: z
      .string()
      .trim()
      .min(1, "Indiquez le prix.")
      .transform((valeur, contexte) => {
        const montant = analyserMontant(valeur, devise);
        if (montant === null || montant < 0) {
          contexte.addIssue({ code: "custom", message: "Prix invalide." });
          return z.NEVER;
        }
        return montant;
      }),
  });
}

export const schemaNomSimple = z.object({
  nom: z.string().trim().min(1, "Le nom est obligatoire.").max(80, "80 caractères au maximum."),
});

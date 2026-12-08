import { z } from "zod";

/** Types d'écran (R11.9). Comptoir et statut client arrivent avec le bloc B14. */
export const TYPES_ECRAN = [
  "toutes_commandes",
  "preparation",
  "comptoir",
  "statut_client",
] as const;
export type TypeEcran = (typeof TYPES_ECRAN)[number];
export const AFFICHAGES_ECRAN = ["par_commande", "par_produit"] as const;
export type AffichageEcran = (typeof AFFICHAGES_ECRAN)[number];
export const ORIENTATIONS_ECRAN = ["auto", "paysage", "portrait"] as const;
export type OrientationEcran = (typeof ORIENTATIONS_ECRAN)[number];

const nom = z
  .string()
  .trim()
  .min(1, "Le nom est obligatoire.")
  .max(40, "40 caractères au maximum.");

export const schemaPoste = z.object({
  nom,
  couleur: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "Couleur au format #RRVVBB."),
});

export const schemaEcran = z.object({
  nom,
  type: z.enum(TYPES_ECRAN, "Type d'écran inconnu."),
  affichage: z.enum(AFFICHAGES_ECRAN, "Affichage inconnu."),
  orientation: z.enum(ORIENTATIONS_ECRAN, "Orientation inconnue."),
});

function minutes(defaut: number) {
  return z.coerce
    .number("Nombre de minutes.")
    .int("Nombre entier de minutes.")
    .min(1, "1 minute au minimum.")
    .max(240, "4 heures au maximum.")
    .default(defaut);
}

/**
 * Paramètres d'un écran (R11.3, R11.10, R11.11), stockés en JSON dans ecrans.parametres.
 * Toute valeur absente ou invalide reprend sa valeur par défaut à la lecture.
 */
export const schemaParametresEcran = z
  .object({
    confirmation: z.boolean().default(true),
    son: z.boolean().default(true),
    chronometre: z.boolean().default(true),
    grandesCartes: z.boolean().default(false),
    seuilAlerte: minutes(10),
    seuilRetard: minutes(20),
    /** Écran public : minutes pendant lesquelles une commande prête reste affichée (R12.3). */
    dureePrete: minutes(10).pipe(z.number().max(120, "2 heures au maximum.")),
    /** Écran public : couleur de fond (vide = couleur du restaurant) (R12.4). */
    couleur: z
      .string()
      .trim()
      .regex(/^(#[0-9a-fA-F]{6})?$/, "Couleur au format #RRVVBB.")
      .default(""),
  })
  .refine((parametres) => parametres.seuilRetard > parametres.seuilAlerte, {
    message: "Le seuil de retard doit dépasser le seuil d'alerte.",
    path: ["seuilRetard"],
  });
export type ParametresEcran = z.infer<typeof schemaParametresEcran>;

export const PARAMETRES_ECRAN_DEFAUT: ParametresEcran = schemaParametresEcran.parse({});

/** Lit les paramètres enregistrés sans jamais échouer. */
export function lireParametresEcran(valeur: unknown): ParametresEcran {
  const analyse = schemaParametresEcran.safeParse(
    valeur && typeof valeur === "object" ? valeur : {},
  );
  return analyse.success ? analyse.data : PARAMETRES_ECRAN_DEFAUT;
}

/** Code d'appairage : 8 caractères, tirets et espaces ignorés. */
export const schemaCodeAppairage = z
  .string()
  .transform((valeur) => valeur.replace(/[^A-Za-z0-9]/g, "").toUpperCase())
  .pipe(z.string().regex(/^[A-HJ-NP-Z2-9]{8}$/, "Le code compte 8 caractères."));

export const schemaCorrectionTache = z.object({
  quantitePrete: z.coerce
    .number("Quantité invalide.")
    .int("Quantité invalide.")
    .min(0, "0 au minimum.")
    .max(99, "99 au maximum."),
  justification: z
    .string()
    .trim()
    .min(3, "Indiquez la raison de la correction.")
    .max(200, "200 caractères au maximum."),
});

/** Niveau d'attente d'une commande à l'écran (R11.11). */
export function niveauAttente(
  minutesEcoulees: number,
  parametres: Pick<ParametresEcran, "seuilAlerte" | "seuilRetard">,
): "normal" | "alerte" | "retard" {
  if (minutesEcoulees >= parametres.seuilRetard) return "retard";
  if (minutesEcoulees >= parametres.seuilAlerte) return "alerte";
  return "normal";
}

/** Mode rush (R14.4) : majoration en minutes ou en pourcentage, pendant une durée. */
export const schemaRush = z
  .object({
    duree: z.coerce
      .number("Durée en minutes.")
      .int("Nombre entier de minutes.")
      .min(5, "5 minutes au minimum.")
      .max(720, "12 heures au maximum."),
    type: z.enum(["minutes", "pourcent"], "Choisissez minutes ou pourcentage."),
    valeur: z.coerce.number("Nombre invalide.").int("Nombre entier.").min(1, "1 au minimum."),
    categories: z.array(z.uuid()).default([]),
  })
  .refine((rush) => rush.valeur <= (rush.type === "minutes" ? 120 : 200), {
    message: "120 minutes ou 200 % au maximum.",
    path: ["valeur"],
  });

/** Temps de préparation en minutes ; vide = pas de valeur à ce niveau. */
export const schemaTempsFacultatif = z
  .string()
  .trim()
  .transform((valeur) => (valeur === "" ? null : Number(valeur)))
  .pipe(
    z
      .number("Nombre de minutes.")
      .int("Nombre entier de minutes.")
      .min(0, "0 au minimum.")
      .max(240, "4 heures au maximum.")
      .nullable(),
  );

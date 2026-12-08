import { z } from "zod";

/** Durées proposées pour un accès support (2 heures au maximum, comme en base). */
export const DUREES_ACCES_SUPPORT = [15, 30, 60, 120] as const;

export const schemaAccesSupport = z.object({
  motif: z
    .string()
    .trim()
    .min(5, "Indiquez le motif de l'accès (5 caractères au moins).")
    .max(300, "Le motif est trop long."),
  mode: z.enum(["lecture", "intervention"], "Choisissez le mode d'accès."),
  duree: z.coerce
    .number()
    .refine(
      (valeur) => (DUREES_ACCES_SUPPORT as readonly number[]).includes(valeur),
      "Choisissez une durée.",
    ),
});

const texteOuNull = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `${max} caractères au maximum.`)
    .transform((valeur) => (valeur === "" ? null : valeur));

/** Paramètres de la plateforme modifiables par le Super Admin. */
export const schemaParametresPlateforme = z.object({
  contactNom: z
    .string()
    .trim()
    .min(2, "Indiquez le nom affiché.")
    .max(120, "120 caractères au maximum."),
  contactEmail: z
    .string()
    .trim()
    .toLowerCase()
    .transform((valeur) => (valeur === "" ? null : valeur))
    .pipe(z.email("Cette adresse e-mail n'est pas valide.").nullable()),
  contactTelephone: texteOuNull(30).refine(
    (valeur) => valeur === null || /^[+0-9 ().-]+$/.test(valeur),
    "Le numéro ne peut contenir que des chiffres, espaces et +.",
  ),
  delaiGraceJours: z.coerce
    .number("Indiquez un nombre de jours.")
    .int("Indiquez un nombre entier de jours.")
    .min(0, "0 jour au minimum.")
    .max(60, "60 jours au maximum."),
});

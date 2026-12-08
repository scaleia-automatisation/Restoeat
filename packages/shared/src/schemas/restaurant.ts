import { z } from "zod";
import type { Devise } from "../argent";

/** Pays proposés à la création d'un restaurant, avec leur devise et leur fuseau horaire par défaut. */
export const PAYS = [
  { code: "FR", nom: "France", devise: "EUR", fuseau: "Europe/Paris" },
  { code: "BE", nom: "Belgique", devise: "EUR", fuseau: "Europe/Brussels" },
  { code: "SN", nom: "Sénégal", devise: "XOF", fuseau: "Africa/Dakar" },
  { code: "CI", nom: "Côte d'Ivoire", devise: "XOF", fuseau: "Africa/Abidjan" },
  { code: "ML", nom: "Mali", devise: "XOF", fuseau: "Africa/Bamako" },
  { code: "BF", nom: "Burkina Faso", devise: "XOF", fuseau: "Africa/Ouagadougou" },
  { code: "BJ", nom: "Bénin", devise: "XOF", fuseau: "Africa/Porto-Novo" },
  { code: "TG", nom: "Togo", devise: "XOF", fuseau: "Africa/Lome" },
  { code: "NE", nom: "Niger", devise: "XOF", fuseau: "Africa/Niamey" },
] as const satisfies readonly { code: string; nom: string; devise: Devise; fuseau: string }[];

export type CodePays = (typeof PAYS)[number]["code"];

export function paysParCode(code: string) {
  return PAYS.find((pays) => pays.code === code);
}

const codesPays = PAYS.map((pays) => pays.code) as [CodePays, ...CodePays[]];

export const schemaCreationRestaurant = z.object({
  nom: z
    .string()
    .trim()
    .min(2, "Le nom doit contenir au moins 2 caractères.")
    .max(120, "Le nom est trop long."),
  ville: z.string().trim().max(100, "Le nom de la ville est trop long."),
  pays: z.enum(codesPays, "Choisissez un pays."),
});

const texteFacultatif = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `${max} caractères au maximum.`)
    .transform((valeur) => (valeur === "" ? null : valeur));

export const schemaInfosRestaurant = z.object({
  nom: z
    .string()
    .trim()
    .min(2, "Le nom doit contenir au moins 2 caractères.")
    .max(120, "Le nom est trop long."),
  raisonSociale: texteFacultatif(160),
  numeroEntreprise: texteFacultatif(40),
  numeroTva: texteFacultatif(40),
  adresse: texteFacultatif(200),
  codePostal: texteFacultatif(20),
  ville: texteFacultatif(100),
  telephone: texteFacultatif(30).refine(
    (valeur) => valeur === null || /^[+0-9 ().-]+$/.test(valeur),
    "Le numéro ne peut contenir que des chiffres, espaces et +.",
  ),
  emailContact: z
    .string()
    .trim()
    .toLowerCase()
    .transform((valeur) => (valeur === "" ? null : valeur))
    .pipe(z.email("Cette adresse e-mail n'est pas valide.").nullable()),
  heureDebutJournee: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Heure invalide (format 04:00)."),
});

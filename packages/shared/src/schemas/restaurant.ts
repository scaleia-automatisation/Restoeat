import { z } from "zod";
import type { Devise } from "../argent";
import { CODES_FORMULES } from "./abonnement";

/**
 * Pays proposés à la création d'un restaurant (Afrique de l'Ouest et centrale, décision D1/D9),
 * avec leur devise et leur fuseau horaire.
 */
export const PAYS = [
  // Afrique de l'Ouest (UEMOA) : franc CFA BCEAO (XOF)
  { code: "SN", nom: "Sénégal", devise: "XOF", fuseau: "Africa/Dakar" },
  { code: "CI", nom: "Côte d'Ivoire", devise: "XOF", fuseau: "Africa/Abidjan" },
  { code: "ML", nom: "Mali", devise: "XOF", fuseau: "Africa/Bamako" },
  { code: "BF", nom: "Burkina Faso", devise: "XOF", fuseau: "Africa/Ouagadougou" },
  { code: "BJ", nom: "Bénin", devise: "XOF", fuseau: "Africa/Porto-Novo" },
  { code: "TG", nom: "Togo", devise: "XOF", fuseau: "Africa/Lome" },
  { code: "NE", nom: "Niger", devise: "XOF", fuseau: "Africa/Niamey" },
  { code: "GW", nom: "Guinée-Bissau", devise: "XOF", fuseau: "Africa/Bissau" },
  // Afrique centrale (CEMAC) : franc CFA BEAC (XAF)
  { code: "CM", nom: "Cameroun", devise: "XAF", fuseau: "Africa/Douala" },
  { code: "GA", nom: "Gabon", devise: "XAF", fuseau: "Africa/Libreville" },
  { code: "CG", nom: "Congo", devise: "XAF", fuseau: "Africa/Brazzaville" },
  { code: "TD", nom: "Tchad", devise: "XAF", fuseau: "Africa/Ndjamena" },
  { code: "CF", nom: "Centrafrique", devise: "XAF", fuseau: "Africa/Bangui" },
  { code: "GQ", nom: "Guinée équatoriale", devise: "XAF", fuseau: "Africa/Malabo" },
  // Afrique du Nord
  { code: "MA", nom: "Maroc", devise: "MAD", fuseau: "Africa/Casablanca" },
] as const satisfies readonly { code: string; nom: string; devise: Devise; fuseau: string }[];

/**
 * Pays proposés dans les informations du restaurant : ceux des fuseaux horaires, c'est-à-dire les
 * pays de la création et la France. Pour en ajouter un : l'ajouter ici (ou dans PAYS) avec son
 * fuseau, et ajouter ses villes dans la table public.villes.
 */
export const PAYS_PARAMETRES = [
  ...PAYS,
  { code: "FR", nom: "France", devise: "EUR", fuseau: "Europe/Paris" },
] as const satisfies readonly { code: string; nom: string; devise: Devise; fuseau: string }[];

export type CodePays = (typeof PAYS)[number]["code"];
export type CodePaysParametres = (typeof PAYS_PARAMETRES)[number]["code"];

export function paysParCode(code: string) {
  return PAYS_PARAMETRES.find((pays) => pays.code === code);
}

/**
 * Fuseaux proposés dans les paramètres : celui de chaque pays proposé.
 * Toutes les heures du restaurant et la remise à 1 des numéros de commande suivent ce choix.
 */
export const FUSEAUX: readonly { valeur: string; libelle: string }[] = PAYS_PARAMETRES.map(
  (pays) => ({ valeur: pays.fuseau, libelle: pays.nom }),
);

const codesPays = PAYS.map((pays) => pays.code) as [CodePays, ...CodePays[]];
const codesPaysParametres = PAYS_PARAMETRES.map((pays) => pays.code) as [
  CodePaysParametres,
  ...CodePaysParametres[],
];

/**
 * Monnaie choisie par le restaurateur dans ses paramètres (franc CFA par défaut).
 * Pour le franc CFA, la devise exacte (XOF ou XAF) découle du pays.
 * Pour ajouter une monnaie : l'ajouter ici, dans DEVISES (argent.ts) et dans la contrainte SQL.
 */
export const MONNAIES = [
  { valeur: "franc_cfa", libelle: "Franc CFA (FCFA)" },
  { valeur: "euro", libelle: "Euro (€)" },
  { valeur: "dirham", libelle: "Dirham marocain (DH)" },
] as const;

export type Monnaie = (typeof MONNAIES)[number]["valeur"];

const valeursMonnaies = MONNAIES.map((monnaie) => monnaie.valeur) as [Monnaie, ...Monnaie[]];
const schemaMonnaie = z.enum(valeursMonnaies, "Choisissez une monnaie.");

/** Monnaie par défaut d'un pays : la sienne (dirham au Maroc), sinon le franc CFA. */
export function monnaieParDefaut(codePays: string): Monnaie {
  const devise = paysParCode(codePays)?.devise;
  return devise ? monnaieDeDevise(devise) : "franc_cfa";
}

export function deviseDuRestaurant(codePays: string, monnaie: Monnaie): Devise {
  if (monnaie === "euro") return "EUR";
  if (monnaie === "dirham") return "MAD";
  const devise = paysParCode(codePays)?.devise;
  return devise === "XAF" ? "XAF" : "XOF";
}

export function monnaieDeDevise(devise: Devise): Monnaie {
  if (devise === "EUR") return "euro";
  if (devise === "MAD") return "dirham";
  return "franc_cfa";
}

export const schemaCreationRestaurant = z.object({
  nom: z
    .string()
    .trim()
    .min(2, "Le nom doit contenir au moins 2 caractères.")
    .max(120, "Le nom est trop long."),
  ville: z.string().trim().max(100, "Le nom de la ville est trop long."),
  pays: z.enum(codesPays, "Choisissez un pays."),
  monnaie: schemaMonnaie.default("franc_cfa"),
  /** Formule de l'essai gratuit de 7 jours. */
  formule: z.enum(CODES_FORMULES, "Choisissez une formule.").default("premium"),
});

const texteFacultatif = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `${max} caractères au maximum.`)
    .transform((valeur) => (valeur === "" ? null : valeur));

/** Latitude ou longitude saisie (virgule ou point) ; vide = non renseignée. */
const coordonnee = (limite: number, message: string) =>
  z
    .string()
    .trim()
    .default("")
    .transform((valeur) => (valeur === "" ? null : Number(valeur.replace(",", "."))))
    .refine((valeur) => valeur === null || Math.abs(valeur) <= limite, message);

const champsInfosRestaurant = z.object({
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
  pays: z.enum(codesPaysParametres, "Choisissez un pays."),
  ville: texteFacultatif(100),
  latitude: coordonnee(90, "Latitude invalide (entre -90 et 90, par exemple 14,6928)."),
  longitude: coordonnee(180, "Longitude invalide (entre -180 et 180, par exemple -17,4467)."),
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
  monnaie: schemaMonnaie,
  fuseauHoraire: z
    .string()
    .refine(
      (valeur) => FUSEAUX.some((fuseau) => fuseau.valeur === valeur),
      "Choisissez un fuseau horaire.",
    ),
  heureDebutJournee: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Heure invalide (format 04:00)."),
});

export const schemaInfosRestaurant = champsInfosRestaurant.superRefine((infos, contexte) => {
  if ((infos.latitude === null) === (infos.longitude === null)) return;
  contexte.addIssue({
    code: "custom",
    path: [infos.latitude === null ? "latitude" : "longitude"],
    message: "Renseignez la latitude et la longitude, ou aucune des deux.",
  });
});

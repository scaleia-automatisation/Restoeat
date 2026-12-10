import { z } from "zod";
import { schemaEmail } from "./auth";

/**
 * Indicatifs téléphoniques proposés à l'inscription. Le marché visé (Afrique de l'Ouest et
 * centrale) vient en tête, dans l'ordre des pays les plus courants ; viennent ensuite les
 * autres pays de la région, le Maroc et quelques pays de la diaspora. La liste est extensible.
 */
export const INDICATIFS_PAYS = [
  { code: "SN", pays: "Sénégal", indicatif: "+221", drapeau: "🇸🇳" },
  { code: "CI", pays: "Côte d'Ivoire", indicatif: "+225", drapeau: "🇨🇮" },
  { code: "CM", pays: "Cameroun", indicatif: "+237", drapeau: "🇨🇲" },
  { code: "TG", pays: "Togo", indicatif: "+228", drapeau: "🇹🇬" },
  { code: "ML", pays: "Mali", indicatif: "+223", drapeau: "🇲🇱" },
  { code: "BF", pays: "Burkina Faso", indicatif: "+226", drapeau: "🇧🇫" },
  { code: "BJ", pays: "Bénin", indicatif: "+229", drapeau: "🇧🇯" },
  { code: "NE", pays: "Niger", indicatif: "+227", drapeau: "🇳🇪" },
  { code: "GN", pays: "Guinée", indicatif: "+224", drapeau: "🇬🇳" },
  { code: "GA", pays: "Gabon", indicatif: "+241", drapeau: "🇬🇦" },
  { code: "CG", pays: "Congo", indicatif: "+242", drapeau: "🇨🇬" },
  { code: "CD", pays: "RD Congo", indicatif: "+243", drapeau: "🇨🇩" },
  { code: "TD", pays: "Tchad", indicatif: "+235", drapeau: "🇹🇩" },
  { code: "CF", pays: "Centrafrique", indicatif: "+236", drapeau: "🇨🇫" },
  { code: "GQ", pays: "Guinée équatoriale", indicatif: "+240", drapeau: "🇬🇶" },
  { code: "GW", pays: "Guinée-Bissau", indicatif: "+245", drapeau: "🇬🇼" },
  { code: "MR", pays: "Mauritanie", indicatif: "+222", drapeau: "🇲🇷" },
  { code: "GM", pays: "Gambie", indicatif: "+220", drapeau: "🇬🇲" },
  { code: "CV", pays: "Cap-Vert", indicatif: "+238", drapeau: "🇨🇻" },
  { code: "GH", pays: "Ghana", indicatif: "+233", drapeau: "🇬🇭" },
  { code: "NG", pays: "Nigeria", indicatif: "+234", drapeau: "🇳🇬" },
  { code: "MA", pays: "Maroc", indicatif: "+212", drapeau: "🇲🇦" },
  { code: "FR", pays: "France", indicatif: "+33", drapeau: "🇫🇷" },
  { code: "BE", pays: "Belgique", indicatif: "+32", drapeau: "🇧🇪" },
  { code: "CH", pays: "Suisse", indicatif: "+41", drapeau: "🇨🇭" },
  { code: "CA", pays: "Canada", indicatif: "+1", drapeau: "🇨🇦" },
  { code: "US", pays: "États-Unis", indicatif: "+1", drapeau: "🇺🇸" },
] as const;

export type CodePaysTelephone = (typeof INDICATIFS_PAYS)[number]["code"];

export const PAYS_PAR_DEFAUT: CodePaysTelephone = "SN";

const CODES_PAYS = INDICATIFS_PAYS.map((p) => p.code) as [
  CodePaysTelephone,
  ...CodePaysTelephone[],
];

/** « 77 123 45 67 » avec le Sénégal devient « +221 77 123 45 67 » (le numéro garde sa saisie). */
export function telephoneComplet(pays: CodePaysTelephone, numero: string): string {
  const indicatif = INDICATIFS_PAYS.find((p) => p.code === pays)?.indicatif ?? "";
  return `${indicatif} ${numero.trim().replace(/\s+/g, " ")}`.trim();
}

/** Étape 1 de l'inscription : identité, téléphone et e-mail (le mot de passe vient après le code). */
export const schemaDemandeInscription = z.object({
  prenom: z
    .string()
    .trim()
    .max(80, "Le prénom est trop long.")
    .min(1, "Le prénom est obligatoire."),
  nom: z.string().trim().max(80, "Le nom est trop long.").min(1, "Le nom est obligatoire."),
  pays: z.enum(CODES_PAYS, { message: "Choisissez l'indicatif de votre pays." }),
  telephone: z
    .string()
    .trim()
    .min(1, "Le numéro de téléphone est obligatoire.")
    .regex(/^[0-9 .()-]+$/, "Le numéro ne peut contenir que des chiffres et des espaces.")
    .refine((valeur) => {
      const n = valeur.replace(/\D/g, "").length;
      return n >= 6 && n <= 14;
    }, "Ce numéro de téléphone n'est pas valide."),
  email: schemaEmail,
  cgu: z.literal("on", {
    message: "Acceptez les conditions d'utilisation et la politique de confidentialité.",
  }),
});

export const schemaCodeInscription = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Le code contient 6 chiffres."),
});

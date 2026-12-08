import { z } from "zod";

const texteNettoye = (max: number, messageMax: string) => z.string().trim().max(max, messageMax);

export const schemaEmail = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Cette adresse e-mail n'est pas valide."));

/** Règles du mot de passe : identiques à la configuration Supabase (10 caractères, lettres et chiffres). */
export const schemaMotDePasse = z
  .string()
  .min(10, "Le mot de passe doit contenir au moins 10 caractères.")
  .max(72, "Le mot de passe ne peut pas dépasser 72 caractères.")
  .regex(/[A-Za-z]/, "Le mot de passe doit contenir au moins une lettre.")
  .regex(/\d/, "Le mot de passe doit contenir au moins un chiffre.");

export const schemaConnexion = z.object({
  identifiant: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "Saisissez votre e-mail ou votre identifiant.")
    .max(254, "Cette valeur est trop longue."),
  motDePasse: z.string().min(1, "Saisissez votre mot de passe.").max(72),
});

export const schemaInscription = z
  .object({
    prenom: texteNettoye(80, "Le prénom est trop long.").min(1, "Le prénom est obligatoire."),
    nom: texteNettoye(80, "Le nom est trop long.").min(1, "Le nom est obligatoire."),
    email: schemaEmail,
    motDePasse: schemaMotDePasse,
    confirmation: z.string(),
    // Case « J'accepte les CGU et la politique de confidentialité » (B25).
    cgu: z.literal("on", {
      message: "Acceptez les conditions d'utilisation et la politique de confidentialité.",
    }),
  })
  .refine((donnees) => donnees.motDePasse === donnees.confirmation, {
    path: ["confirmation"],
    message: "Les deux mots de passe ne correspondent pas.",
  });

export const schemaMotDePasseOublie = z.object({ email: schemaEmail });

export const schemaNouveauMotDePasse = z
  .object({ motDePasse: schemaMotDePasse, confirmation: z.string() })
  .refine((donnees) => donnees.motDePasse === donnees.confirmation, {
    path: ["confirmation"],
    message: "Les deux mots de passe ne correspondent pas.",
  });

export const schemaChangementMotDePasse = z
  .object({
    motDePasseActuel: z.string().min(1, "Saisissez votre mot de passe actuel."),
    motDePasse: schemaMotDePasse,
    confirmation: z.string(),
  })
  .refine((donnees) => donnees.motDePasse === donnees.confirmation, {
    path: ["confirmation"],
    message: "Les deux mots de passe ne correspondent pas.",
  });

export const schemaProfil = z.object({
  prenom: texteNettoye(80, "Le prénom est trop long.").min(1, "Le prénom est obligatoire."),
  nom: texteNettoye(80, "Le nom est trop long.").min(1, "Le nom est obligatoire."),
  telephone: z
    .string()
    .trim()
    .max(30, "Le numéro est trop long.")
    .regex(/^[+0-9 ().-]*$/, "Le numéro ne peut contenir que des chiffres, espaces et +.")
    .transform((valeur) => (valeur === "" ? null : valeur)),
});

export const schemaCodeDoubleAuthentification = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Le code contient 6 chiffres."),
});

/** Vrai si la saisie ressemble à une adresse e-mail (sinon, c'est un identifiant). */
export function estEmail(saisie: string): boolean {
  return saisie.includes("@");
}

/**
 * Garde uniquement une redirection interne (« /compte »), jamais vers un autre site
 * (« //exemple.com », « https://… »), pour éviter les redirections piégées.
 */
export function cheminRedirectionSur(valeur: unknown, defaut: string): string {
  if (typeof valeur !== "string") return defaut;
  if (!valeur.startsWith("/") || valeur.startsWith("//") || valeur.startsWith("/\\")) return defaut;
  if (/[\r\n]/.test(valeur)) return defaut;
  return valeur;
}

import { z } from "zod";

/** Version en vigueur des CGU et de la politique de confidentialité (B25). */
export const VERSION_CGU = "2026-12";

export const TYPES_DEMANDE_RGPD = [
  "acces",
  "rectification",
  "effacement",
  "opposition",
  "portabilite",
  "autre",
] as const;
export type TypeDemandeRgpd = (typeof TYPES_DEMANDE_RGPD)[number];

export const LIBELLES_DEMANDE_RGPD: Record<TypeDemandeRgpd, string> = {
  acces: "Accéder à mes données",
  rectification: "Corriger mes données",
  effacement: "Effacer mes données",
  opposition: "M'opposer à un traitement",
  portabilite: "Récupérer mes données (portabilité)",
  autre: "Autre question sur mes données",
};

/** Demande RGPD : l'e-mail n'est obligatoire que pour un visiteur non connecté. */
export const schemaDemandeRgpd = z.object({
  type: z.enum(TYPES_DEMANDE_RGPD, { message: "Choisissez le type de demande." }),
  message: z
    .string()
    .trim()
    .min(1, "Décrivez votre demande.")
    .max(2000, "2 000 caractères au plus."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "Adresse e-mail trop longue.")
    .refine((v) => v === "" || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "Adresse e-mail invalide.")
    .optional()
    .default(""),
});

/** Suppression de compte : l'utilisateur recopie le mot SUPPRIMER. */
export const schemaSuppressionCompte = z.object({
  confirmation: z
    .string()
    .trim()
    .refine((v) => v.toUpperCase() === "SUPPRIMER", "Recopiez le mot SUPPRIMER pour confirmer."),
});

/** Traitement d'une demande par le Super Admin. */
export const schemaTraitementDemandeRgpd = z
  .object({
    statut: z.enum(["en_cours", "traitee", "refusee"], { message: "Choisissez un statut." }),
    reponse: z.string().trim().max(2000, "2 000 caractères au plus.").optional().default(""),
  })
  .refine((d) => d.statut !== "refusee" || d.reponse.length > 0, {
    path: ["reponse"],
    message: "Expliquez le motif du refus.",
  });

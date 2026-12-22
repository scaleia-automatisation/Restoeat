import { z } from "zod";
import { analyserMontant, estDevise, type Devise } from "../argent";

/** Durée de l'essai gratuit, en Essentiel comme en Premium (la date de fin est calculée en base). */
export const JOURS_ESSAI = 7;

/** Codes internes des formules (« Essentiel » et « Premium » à l'écran). */
export const CODES_FORMULES = ["essentielle", "premium"] as const;

export type CodeFormule = (typeof CODES_FORMULES)[number];

/** Moyens de règlement d'un abonnement saisis par le Super Admin (la carte passe par Stripe). */
export const MOYENS_REGLEMENT = [
  { valeur: "orange_money", libelle: "Orange Money" },
  { valeur: "wave", libelle: "Wave" },
  { valeur: "virement", libelle: "Virement" },
  { valeur: "especes", libelle: "Espèces" },
  { valeur: "autre", libelle: "Autre" },
] as const;

export type MoyenReglement = (typeof MOYENS_REGLEMENT)[number]["valeur"] | "carte_stripe";

const valeursMoyens = MOYENS_REGLEMENT.map((moyen) => moyen.valeur) as [
  Exclude<MoyenReglement, "carte_stripe">,
  ...Exclude<MoyenReglement, "carte_stripe">[],
];

export const STATUTS_ABONNEMENT = {
  essai: "Essai gratuit",
  actif: "Actif",
  en_retard: "En retard",
  annule: "Annulé",
} as const;

export type StatutAbonnement = keyof typeof STATUTS_ABONNEMENT;

/** Paiement reçu hors Stripe. Le montant est saisi comme un humain l'écrit (« 32 732 », « 49,90 »). */
export const schemaPaiementManuel = z
  .object({
    devise: z.string().refine(estDevise, "Devise inconnue."),
    montant: z.string().trim().min(1, "Indiquez le montant reçu."),
    moyen: z.enum(valeursMoyens, "Choisissez le moyen de paiement."),
    reference: z.string().trim().max(120, "120 caractères au maximum."),
    mois: z.coerce
      .number("Indiquez un nombre de mois.")
      .int("Indiquez un nombre entier de mois.")
      .min(1, "1 mois au minimum.")
      .max(24, "24 mois au maximum."),
  })
  .transform((valeurs, contexte) => {
    const devise = valeurs.devise as Devise;
    const montant = analyserMontant(valeurs.montant, devise);
    if (montant === null || montant <= 0) {
      contexte.addIssue({ code: "custom", path: ["montant"], message: "Montant invalide." });
      return z.NEVER;
    }
    return { ...valeurs, devise, montant };
  });

/** Changement de statut d'un restaurant par le Super Admin (motif obligatoire pour suspendre ou résilier). */
export const schemaChangementStatut = z
  .object({
    statut: z.enum(["actif", "suspendu", "resilie"], "Choisissez un statut."),
    motif: z.string().trim().max(300, "300 caractères au maximum."),
  })
  .refine((valeurs) => valeurs.statut === "actif" || valeurs.motif.length >= 3, {
    path: ["motif"],
    message: "Indiquez le motif.",
  });

/** Coordonnées de paiement manuel affichées aux restaurants. */
export const schemaCoordonneesPaiement = z.object({
  orangeMoney: z.string().trim().max(40, "40 caractères au maximum."),
  wave: z.string().trim().max(40, "40 caractères au maximum."),
  virement: z.string().trim().max(300, "300 caractères au maximum."),
});

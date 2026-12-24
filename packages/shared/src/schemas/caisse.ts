import { z } from "zod";
import { analyserMontant, type Devise } from "../argent";
import { analyserTaux } from "./catalogue";

function montantPositif(devise: Devise) {
  return z
    .string()
    .trim()
    .min(1, "Indiquez le montant.")
    .transform((valeur, contexte) => {
      const montant = analyserMontant(valeur, devise);
      if (montant === null || montant <= 0 || montant > 1_000_000_000) {
        contexte.addIssue({ code: "custom", message: "Montant invalide." });
        return z.NEVER;
      }
      return montant;
    });
}

const motif = z.string().trim().min(3, "Indiquez le motif.").max(200, "200 caractères au maximum.");

/** Encaissement déclaré (R9.1). Pour les espèces, le montant est la somme reçue. */
export function schemaEncaissement(devise: Devise) {
  return z.object({
    moyen: z.uuid("Choisissez le moyen de paiement."),
    montant: montantPositif(devise),
    payeur: z.string().trim().max(60, "60 caractères au maximum."),
    reference: z.string().trim().max(80, "80 caractères au maximum."),
  });
}

/** Correction d'un encaissement (R9.7) : nouveau moyen, nouveau montant, motif. */
export function schemaModificationEncaissement(devise: Devise) {
  return schemaRemboursement(devise);
}

export function schemaRemboursement(devise: Devise) {
  return z.object({
    moyen: z.uuid("Choisissez le moyen de paiement."),
    montant: montantPositif(devise),
    motif,
  });
}

/** Remise (R9.11) : un montant (« 500 ») ou un pourcentage (« 10 % »), avec motif. */
export function schemaRemise(devise: Devise) {
  return z
    .object({ valeur: z.string().trim().min(1, "Indiquez la remise."), motif })
    .transform((saisie, contexte) => {
      if (saisie.valeur.endsWith("%")) {
        const taux = analyserTaux(saisie.valeur.slice(0, -1));
        if (taux === null || taux <= 0 || taux > 10000) {
          contexte.addIssue({ code: "custom", path: ["valeur"], message: "Pourcentage invalide." });
          return z.NEVER;
        }
        return { type: "pourcentage" as const, valeur: taux, motif: saisie.motif };
      }
      const montant = analyserMontant(saisie.valeur, devise);
      if (montant === null || montant < 0) {
        contexte.addIssue({ code: "custom", path: ["valeur"], message: "Remise invalide." });
        return z.NEVER;
      }
      return { type: "montant" as const, valeur: montant, motif: saisie.motif };
    });
}

export const schemaMotif = z.object({ motif });

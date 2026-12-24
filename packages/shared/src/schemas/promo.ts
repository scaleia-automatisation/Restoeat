import { z } from "zod";

/** Code promo (R9.19) : quatre chiffres, zéros au début compris. */
export const MOTIF_CODE_PROMO = /^\d{4}$/;

const dateJour = (message: string) => z.iso.date(message);

/** Création d'un code promo par le propriétaire. Les deux jours sont inclus. */
export const schemaCodePromo = z
  .object({
    code: z.string().trim().regex(MOTIF_CODE_PROMO, "Le code a exactement 4 chiffres."),
    pourcentage: z
      .string()
      .trim()
      .regex(/^\d{1,3}\s*%?$/, "Indiquez un pourcentage entre 1 et 100.")
      .transform((valeur) => Number.parseInt(valeur, 10))
      .refine((valeur) => valeur >= 1 && valeur <= 100, "Indiquez un pourcentage entre 1 et 100."),
    debut: dateJour("Indiquez la date de début."),
    fin: dateJour("Indiquez la date de fin."),
  })
  .refine((promo) => promo.fin >= promo.debut, {
    path: ["fin"],
    message: "La fin doit suivre le début.",
  });

/** Champs facultatifs d'une commande : code promo et carte de fidélité (R16.6). */
export const champCodePromo = z
  .string()
  .trim()
  .regex(/^(\d{4})?$/, "Le code promo a 4 chiffres.")
  .optional()
  .default("");
export const champCarteFidelite = z
  .string()
  .trim()
  .regex(/^([A-Za-z0-9][A-Za-z0-9 -]{2,29})?$/, "Carte de fidélité : 3 à 30 lettres ou chiffres.")
  .optional()
  .default("");

/** Réduction sur les produits (hors frais de livraison), arrondie comme en base. */
export function reductionPromo(sousTotal: number, pourcentage: number): number {
  return Math.round((sousTotal * pourcentage) / 100);
}

/** « Code promo 1234 (−10 %) », ou « Remise » quand elle est accordée à la main. */
export function libelleRemise(code?: string | null, pourcentage?: number | null): string {
  if (!code) return "Remise";
  return pourcentage ? `Code promo ${code} (-${pourcentage} %)` : `Code promo ${code}`;
}

export type EtatCodePromo = "valable" | "a_venir" | "expire" | "desactive";

/** État d'un code au jour donné (« AAAA-MM-JJ », fuseau du restaurant). */
export function etatCodePromo(
  promo: { actif: boolean; debut: string; fin: string },
  aujourdhui: string,
): EtatCodePromo {
  if (promo.fin < aujourdhui) return "expire";
  if (!promo.actif) return "desactive";
  return promo.debut > aujourdhui ? "a_venir" : "valable";
}

import { z } from "zod";
import { analyserMontant, formaterMontant, type Devise } from "../argent";

/** Remises rapides de la caisse et du comptoir (R9.21). La base n'accepte que ces pourcentages. */
export const POURCENTAGES_REMISE = [5, 10, 15, 20] as const;

export type TypeRemise = "pourcentage" | "montant";

/** Remise demandée par l'équipe : celle d'un profil, ou un pourcentage rapide avec son motif. */
export const schemaChoixRemise = z.union([
  z.object({ profilId: z.uuid(), employeId: z.uuid().nullable().default(null) }),
  z.object({ pourcentage: z.literal(POURCENTAGES_REMISE), motifId: z.uuid() }),
]);
export type ChoixRemise = z.input<typeof schemaChoixRemise>;

/** Forme attendue par la base. */
export function choixRemisePourBase(choix: ChoixRemise): Record<string, string | number | null> {
  return "profilId" in choix
    ? { profil_id: choix.profilId, employe_id: choix.employeId ?? null }
    : { pourcentage: choix.pourcentage, motif_id: choix.motifId };
}

/** Montant déduit des produits (hors livraison), arrondi comme en base, jamais plus que leur prix. */
export function montantRemise(produits: number, type: TypeRemise, valeur: number): number {
  return type === "pourcentage"
    ? Math.round((produits * valeur) / 100)
    : Math.min(valeur, produits);
}

/** « 20 % » ou « 3 000 FCFA ». */
export function valeurRemise(type: TypeRemise, valeur: number, devise: Devise): string {
  return type === "pourcentage" ? `${valeur} %` : formaterMontant(valeur, devise);
}

/** Réglage d'un profil. Une valeur vide vaut 0 : le profil n'est pas proposé à la caisse. */
export function schemaProfilRemise(devise: Devise) {
  return z
    .object({
      nom: z
        .string()
        .trim()
        .min(2, "Indiquez le nom du profil.")
        .max(40, "40 caractères au maximum."),
      type: z.enum(["pourcentage", "montant"]),
      valeur: z.string().trim(),
    })
    .transform((saisie, contexte) => {
      const texte = saisie.valeur.replace(/\s*%$/, "");
      const valeur =
        texte === ""
          ? 0
          : saisie.type === "montant"
            ? analyserMontant(texte, devise)
            : /^\d{1,3}$/.test(texte)
              ? Number(texte)
              : null;
      if (valeur === null || valeur < 0 || (saisie.type === "pourcentage" && valeur > 100)) {
        contexte.addIssue({
          code: "custom",
          path: ["valeur"],
          message:
            saisie.type === "montant"
              ? "Montant invalide."
              : "Indiquez un pourcentage entier entre 1 et 100.",
        });
        return z.NEVER;
      }
      return { ...saisie, valeur };
    });
}

export const schemaMotifRemise = z.object({
  libelle: z
    .string()
    .trim()
    .min(3, "3 caractères au minimum.")
    .max(60, "60 caractères au maximum."),
});

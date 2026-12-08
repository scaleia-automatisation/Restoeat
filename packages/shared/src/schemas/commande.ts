import { z } from "zod";

export const MODES_COMMANDE = ["sur_place", "emporter", "click_collect", "livraison"] as const;

const identifiant = z.uuid("Identifiant invalide.");
const texteFacultatif = (maximum: number) =>
  z.string().trim().max(maximum, `${maximum} caractères au maximum.`).optional().default("");

/** Commande envoyée par l'écran de caisse. Les prix ne sont jamais envoyés : le serveur les calcule. */
export const schemaNouvelleCommande = z
  .object({
    cle: identifiant,
    mode: z.enum(MODES_COMMANDE, "Choisissez le mode de commande."),
    tableId: identifiant.nullable().default(null),
    chevaletId: identifiant.nullable().default(null),
    /** Saisie locale « AAAA-MM-JJTHH:MM », dans le fuseau du restaurant. */
    programmeePour: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Date et heure invalides.")
      .nullable()
      .default(null),
    client: z
      .object({
        prenom: texteFacultatif(60),
        nom: texteFacultatif(60),
        telephone: z
          .string()
          .trim()
          .regex(/^(\+?[0-9 ]{6,20})?$/, "Numéro de téléphone invalide.")
          .optional()
          .default(""),
      })
      .default({ prenom: "", nom: "", telephone: "" }),
    instructions: texteFacultatif(500),
    lignes: z
      .array(
        z.object({
          produitId: identifiant,
          varianteId: identifiant.nullable().default(null),
          quantite: z.number().int().min(1, "Quantité invalide.").max(99, "99 au maximum."),
          instructions: texteFacultatif(200),
          options: z
            .array(
              z.object({
                choixId: identifiant,
                quantite: z.number().int().min(1).max(20),
              }),
            )
            .max(50)
            .default([]),
        }),
      )
      .min(1, "Le panier est vide.")
      .max(100, "100 lignes au maximum."),
  })
  .refine(
    (commande) => commande.mode === "sur_place" || (!commande.tableId && !commande.chevaletId),
    {
      path: ["mode"],
      message: "La table ou le chevalet ne concerne que le sur place.",
    },
  );

export type NouvelleCommande = z.input<typeof schemaNouvelleCommande>;

export const schemaAnnulation = z.object({
  motif: z
    .string()
    .trim()
    .min(3, "Indiquez le motif de l'annulation.")
    .max(200, "200 caractères au maximum."),
});

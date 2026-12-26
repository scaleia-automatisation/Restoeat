import { z } from "zod";
import { champCarteFidelite, champCodePromo } from "./promo";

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
    codePromo: champCodePromo,
    carteFidelite: champCarteFidelite,
    /** Dépense 100 points de fidélité du client (R16.7). */
    utiliserPoints: z.boolean().optional().default(false),
    /** Livraison seulement (R8.11). */
    livraison: z
      .object({
        adresse: z.string().trim().max(300, "300 caractères au maximum."),
        /** Quartier livré choisi ; obligatoire si le restaurant en a coché (R17.21). */
        quartierId: identifiant.nullable().default(null),
        indications: texteFacultatif(300),
      })
      .nullable()
      .default(null),
    /** Heure de retrait ou de livraison demandée (instant ISO), ou null pour « dès que possible ». */
    heureSouhaitee: z.iso
      .datetime({ offset: true, message: "Heure souhaitée invalide." })
      .nullable()
      .default(null),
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
  )
  .refine((c) => c.mode !== "livraison" || (c.livraison?.adresse.length ?? 0) >= 5, {
    path: ["livraison", "adresse"],
    message: "Indiquez l'adresse de livraison.",
  });

export type NouvelleCommande = z.input<typeof schemaNouvelleCommande>;

export const schemaAnnulation = z.object({
  motif: z
    .string()
    .trim()
    .min(3, "Indiquez le motif de l'annulation.")
    .max(200, "200 caractères au maximum."),
});

const lignesCommande = schemaNouvelleCommande.shape.lignes;

/** Commande d'un client sur la marketplace (R17.3, R17.7). Prix et disponibilités vérifiés en base. */
export const schemaCommandeEnLigne = z
  .object({
    cle: identifiant,
    /** « sur_place » seulement depuis le QR code d'une table ou d'un chevalet (R13.5). */
    mode: z.enum(
      ["click_collect", "livraison", "sur_place"],
      "Choisissez le retrait ou la livraison.",
    ),
    /** Créneau choisi parmi ceux proposés (instant ISO), ou null pour « dès que possible ». */
    programmeePour: z.iso
      .datetime({ offset: true, message: "Créneau invalide." })
      .nullable()
      .default(null),
    client: z.object({
      prenom: z
        .string()
        .trim()
        .min(1, "Indiquez votre prénom.")
        .max(60, "60 caractères au maximum."),
      nom: texteFacultatif(60),
      telephone: z
        .string()
        .trim()
        .regex(/^(\+?[0-9 ]{6,20})?$/, "Indiquez un numéro de téléphone valide."),
      /** Facultatif : confirmation et lien de suivi par e-mail (B20). */
      email: z
        .union([z.literal(""), z.email("Adresse e-mail invalide.").max(254)])
        .optional()
        .default(""),
    }),
    instructions: texteFacultatif(500),
    codePromo: champCodePromo,
    carteFidelite: champCarteFidelite,
    /** Dépense 100 points de fidélité du client (R16.7). */
    utiliserPoints: z.boolean().optional().default(false),
    /** Livraison seulement : adresse, indications et position facultative (R17.15). */
    livraison: z
      .object({
        adresse: z.string().trim().max(300, "300 caractères au maximum."),
        /** Quartier livré choisi ; obligatoire si le restaurant en a coché (R17.21). */
        quartierId: identifiant.nullable().default(null),
        indications: texteFacultatif(300),
        latitude: z.number().min(-90).max(90).nullable().default(null),
        longitude: z.number().min(-180).max(180).nullable().default(null),
      })
      .nullable()
      .default(null),
    lignes: lignesCommande,
  })
  .refine((c) => c.mode !== "livraison" || (c.livraison?.adresse.length ?? 0) >= 5, {
    path: ["livraison", "adresse"],
    message: "Indiquez l'adresse de livraison.",
  })
  .refine((c) => c.mode === "sur_place" || c.client.telephone.length > 0, {
    path: ["client", "telephone"],
    message: "Indiquez un numéro de téléphone valide.",
  });

export type CommandeEnLigne = z.input<typeof schemaCommandeEnLigne>;

/** Commande passée par le client sur la borne du restaurant (R17.23) : aucune coordonnée obligatoire. */
export const schemaCommandeBorne = z.object({
  cle: identifiant,
  mode: z.enum(["sur_place", "emporter"], "Choisissez sur place ou à emporter."),
  paiement: z.enum(["comptoir", "carte"], "Choisissez le mode de paiement."),
  client: z.object({
    telephone: z
      .string()
      .trim()
      .regex(/^(\+?[0-9 ]{6,20})?$/, "Indiquez un numéro de téléphone valide."),
    email: z.union([z.literal(""), z.email("Adresse e-mail invalide.").max(254)]),
  }),
  codePromo: champCodePromo,
  carteFidelite: champCarteFidelite,
  lignes: lignesCommande,
});

export type CommandeBorne = z.input<typeof schemaCommandeBorne>;

import { z } from "zod";
import { analyserMontant, type Devise } from "../argent";

/** Moyens de paiement proposés par défaut (R9.2). « autre » : ajouté par le restaurant. */
export const CODES_MOYENS_PAIEMENT = [
  "especes",
  "orange_money",
  "wave",
  "carte_bancaire",
  "cheque",
  "ticket_restaurant",
  "autre",
] as const;
export type CodeMoyenPaiement = (typeof CODES_MOYENS_PAIEMENT)[number];

export const schemaMoyenPaiement = z.object({
  libelle: z.string().trim().min(1, "Le nom est obligatoire.").max(40, "40 caractères au maximum."),
});

function montantFacultatif(devise: Devise) {
  return z
    .string()
    .trim()
    .transform((valeur, contexte) => {
      if (valeur === "") return 0;
      const montant = analyserMontant(valeur, devise);
      if (montant === null || montant < 0 || montant > 1_000_000_000) {
        contexte.addIssue({ code: "custom", message: "Montant invalide." });
        return z.NEVER;
      }
      return montant;
    });
}

/** Réglages d'un mode de commande ; les champs de livraison ne servent qu'à la livraison. */
export function schemaModeCommande(devise: Devise) {
  return z.object({
    actif: z.boolean(),
    delaiMinimum: z
      .string()
      .trim()
      .transform((valeur) => (valeur === "" ? 0 : Number(valeur)))
      .pipe(
        z
          .number("Nombre de minutes.")
          .int("Nombre entier de minutes.")
          .min(0, "0 au minimum.")
          .max(1440, "24 heures au maximum."),
      ),
    fraisLivraison: montantFacultatif(devise),
    minimumCommande: montantFacultatif(devise),
    rayonKm: z
      .string()
      .trim()
      .transform((valeur) => (valeur === "" ? null : Number(valeur.replace(",", "."))))
      .pipe(
        z
          .number("Distance en kilomètres.")
          .min(0.5, "0,5 km au minimum.")
          .max(100, "100 km au maximum.")
          .nullable(),
      )
      .default(null),
    modalitesRemise: z.string().trim().max(300, "300 caractères au maximum.").default(""),
  });
}

/** Quartiers cochés, en JSON : un prix pour chacun, 0 pour une livraison gratuite (R17.21). */
export function schemaQuartiersLivraison(devise: Devise) {
  return z
    .string()
    .transform((valeur, contexte): unknown => {
      try {
        return JSON.parse(valeur);
      } catch {
        contexte.addIssue({ code: "custom", message: "Quartiers invalides." });
        return z.NEVER;
      }
    })
    .pipe(
      z
        .array(
          z.object({
            id: z.uuid().optional(),
            nom: z.string().trim().min(2).max(60),
            prix: z.string(),
          }),
          "Quartiers invalides.",
        )
        .max(300, "300 quartiers au maximum."),
    )
    .transform((quartiers, contexte) =>
      quartiers.map((quartier) => {
        const prix = analyserMontant(quartier.prix, devise);
        if (prix === null || prix < 0 || prix > 1_000_000_000) {
          contexte.addIssue({
            code: "custom",
            message: `Indiquez le prix de livraison pour « ${quartier.nom} » (0 : gratuit).`,
          });
          return z.NEVER;
        }
        // Un quartier de la liste est désigné par son identifiant, un nouveau par son nom.
        return quartier.id ? { id: quartier.id, prix } : { nom: quartier.nom, prix };
      }),
    );
}

export const schemaTable = z.object({
  nom: z.string().trim().min(1, "Le nom est obligatoire.").max(30, "30 caractères au maximum."),
  places: z
    .string()
    .trim()
    .transform((valeur) => (valeur === "" ? 4 : Number(valeur)))
    .pipe(
      z
        .number("Nombre de places.")
        .int("Nombre entier.")
        .min(1, "Au moins 1.")
        .max(50, "50 au maximum."),
    ),
  zone: z.string().trim().max(40, "40 caractères au maximum."),
});

const numeroChevalet = z
  .string()
  .trim()
  .min(1, "Indiquez un numéro.")
  .transform(Number)
  .pipe(
    z
      .number("Numéro invalide.")
      .int("Nombre entier.")
      .min(1, "Au moins 1.")
      .max(999, "999 au maximum."),
  );

/** Création de chevalets numérotés en une fois, du numéro « de » au numéro « à » (100 au plus). */
export const schemaChevalets = z
  .object({ de: numeroChevalet, a: numeroChevalet })
  .refine((plage) => plage.a >= plage.de, {
    path: ["a"],
    message: "Le dernier numéro doit être plus grand que le premier.",
  })
  .refine((plage) => plage.a - plage.de < 100, {
    path: ["a"],
    message: "100 chevalets au plus en une fois.",
  });

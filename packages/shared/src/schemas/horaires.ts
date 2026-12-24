import { z } from "zod";

export const JOURS_SEMAINE = [
  { valeur: 1, libelle: "Lundi" },
  { valeur: 2, libelle: "Mardi" },
  { valeur: 3, libelle: "Mercredi" },
  { valeur: 4, libelle: "Jeudi" },
  { valeur: 5, libelle: "Vendredi" },
  { valeur: 6, libelle: "Samedi" },
  { valeur: 7, libelle: "Dimanche" },
] as const;

/** « À emporter » vaut aussi pour les commandes en ligne à retirer (`click_collect` en base, R8.2). */
export const MODES_HORAIRE = [
  { valeur: "sur_place", libelle: "Sur place" },
  { valeur: "emporter", libelle: "À emporter" },
  { valeur: "livraison", libelle: "Livraison" },
] as const;

export const DUREES_RUPTURE = [
  { valeur: "1h", libelle: "1 heure" },
  { valeur: "3h", libelle: "3 heures" },
  { valeur: "fermeture", libelle: "Jusqu'à la fin du service" },
  { valeur: "journee", libelle: "Jusqu'à demain matin" },
  { valeur: "jours", libelle: "Plusieurs jours" },
  { valeur: "personnalisee", libelle: "Jusqu'à une date précise" },
  { valeur: "manuelle", libelle: "Jusqu'à ce que je la remette en vente" },
] as const;

export const CIBLES_RUPTURE = ["produit", "variante", "choix", "ingredient"] as const;

const heure = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Heure invalide (ex. 11:30).");

export const schemaPlageHoraire = z
  .object({
    mode: z.enum(
      MODES_HORAIRE.map((mode) => mode.valeur) as [string, ...string[]],
      "Mode inconnu.",
    ),
    jours: z.array(z.coerce.number().int().min(1).max(7)).min(1, "Choisissez au moins un jour."),
    ouverture: heure,
    fermeture: heure,
  })
  .refine((plage) => plage.ouverture !== plage.fermeture, {
    path: ["fermeture"],
    message: "La fermeture doit être différente de l'ouverture.",
  });

export const schemaPlageVente = z
  .object({
    jours: z.array(z.coerce.number().int().min(1).max(7)).min(1, "Choisissez au moins un jour."),
    debut: heure,
    fin: heure,
  })
  .refine((plage) => plage.debut !== plage.fin, {
    path: ["fin"],
    message: "La fin doit être différente du début.",
  });

/** Les dates sont saisies dans le fuseau du restaurant ; la conversion se fait côté serveur. */
export const schemaFermeture = z
  .object({
    type: z.enum(["exceptionnelle", "ferie", "vacances"], "Type inconnu."),
    debut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide."),
    fin: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide."),
    motif: z.string().trim().max(200, "200 caractères au maximum."),
  })
  .refine((fermeture) => fermeture.fin >= fermeture.debut, {
    path: ["fin"],
    message: "La fin doit être après le début.",
  });

export const schemaRupture = z
  .object({
    cible: z
      .string()
      .regex(/^(produit|variante|choix|ingredient):[0-9a-f-]{36}$/, "Choisissez ce qui manque."),
    motif: z.string().trim().min(1, "Indiquez la raison.").max(200, "200 caractères au maximum."),
    duree: z.enum(
      DUREES_RUPTURE.map((duree) => duree.valeur) as [string, ...string[]],
      "Choisissez une durée.",
    ),
    nombreJours: z.string().trim(),
    jusquA: z.string().trim(),
  })
  .superRefine((rupture, contexte) => {
    if (rupture.duree === "jours" && !/^([1-9]|[1-5]\d|60)$/.test(rupture.nombreJours)) {
      contexte.addIssue({ code: "custom", path: ["nombreJours"], message: "Entre 1 et 60 jours." });
    }
    if (
      rupture.duree === "personnalisee" &&
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(rupture.jusquA)
    ) {
      contexte.addIssue({
        code: "custom",
        path: ["jusquA"],
        message: "Indiquez la date et l'heure.",
      });
    }
  });

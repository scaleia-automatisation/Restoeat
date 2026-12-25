import { z } from "zod";
import { PERMISSIONS } from "../permissions";
import { schemaEmail, schemaMotDePasse } from "./auth";

/** Domaine des adresses techniques des comptes créés par identifiant (jamais affichées). */
export const DOMAINE_COMPTES_IDENTIFIANT = "employes.restoeat.local";

/** Adresse de connexion interne d'un employé sans e-mail. */
export function emailTechnique(identifiant: string): string {
  return `${identifiant.toLowerCase()}@${DOMAINE_COMPTES_IDENTIFIANT}`;
}

const schemaRoleId = z.uuid("Choisissez un rôle.");

/** Libellés lisibles des permissions, pour les écrans de rôles personnalisés. */
export const LIBELLES_PERMISSIONS: Record<(typeof PERMISSIONS)[number], string> = {
  "tableau_de_bord.voir": "Voir le tableau de bord",
  "commandes.creer": "Créer des commandes",
  "commandes.annuler": "Annuler des commandes",
  "commandes.regrouper": "Regrouper des commandes",
  "encaissements.enregistrer": "Enregistrer des encaissements",
  "encaissements.corriger": "Annuler, corriger, rembourser",
  "caisse.cloturer": "Clôturer la caisse",
  "preparation.valider": "Valider la préparation",
  "preparation.corriger": "Corriger une validation de préparation",
  "catalogue.modifier": "Modifier les produits et compositions",
  "catalogue.rupture": "Mettre en rupture",
  "horaires.modifier": "Modifier les horaires",
  "clients.gerer": "Gérer les clients",
  "employes.gerer": "Gérer les employés et les rôles",
  "materiel.gerer": "Gérer les écrans et imprimantes",
  "statistiques.voir": "Voir les statistiques",
  "parametres.modifier": "Modifier les paramètres et la marketplace",
  "abonnement.gerer": "Gérer l'abonnement",
};

export const schemaInvitationEmploye = z.object({
  email: schemaEmail,
  roleId: schemaRoleId,
});

export const schemaIdentifiant = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9][a-z0-9._-]{2,39}$/,
    "3 à 40 caractères : lettres sans accent, chiffres, point, tiret ou tiret bas.",
  );

/** Compte d'un employé sans adresse e-mail : il se connecte avec un identifiant. */
export const schemaCompteIdentifiant = z.object({
  prenom: z
    .string()
    .trim()
    .min(1, "Le prénom est obligatoire.")
    .max(80, "Le prénom est trop long."),
  nom: z.string().trim().max(80, "Le nom est trop long."),
  identifiant: schemaIdentifiant,
  motDePasse: schemaMotDePasse,
  roleId: schemaRoleId,
  /** Code employé à chiffres, unique dans le restaurant : il signe les actions de caisse (B16b). */
  codeEmploye: z
    .string()
    .trim()
    .regex(/^(\d{4,6})?$/, "Le code contient 4 à 6 chiffres.")
    .optional()
    .default(""),
});

export const schemaChangementRole = z.object({ roleId: schemaRoleId });

export const schemaCodePin = z.object({
  codePin: z
    .string()
    .trim()
    .regex(/^\d{4,6}$/, "Le code PIN contient 4 à 6 chiffres."),
});

export const schemaRolePersonnalise = z.object({
  nom: z
    .string()
    .trim()
    .min(2, "Le nom du rôle est trop court.")
    .max(60, "Le nom du rôle est trop long."),
  permissions: z.array(z.enum(PERMISSIONS)).max(PERMISSIONS.length),
});

/** Cases du formulaire des permissions d'une personne : celles affichées, dont celles cochées. */
export const schemaPermissionsEmploye = z
  .object({
    affichees: z.array(z.enum(PERMISSIONS)).min(1).max(PERMISSIONS.length),
    permissions: z.array(z.enum(PERMISSIONS)).max(PERMISSIONS.length),
  })
  .transform(({ affichees, permissions }) => ({
    cochees: affichees.filter((permission) => permissions.includes(permission)),
    decochees: affichees.filter((permission) => !permissions.includes(permission)),
  }));

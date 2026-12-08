import type { ZodError } from "zod";

/** Codes d'erreur communs à toute l'application (web, Print Bridge, futures apps mobiles). */
export const CODES_ERREUR = [
  "NON_AUTHENTIFIE",
  "ACCES_REFUSE",
  "INTROUVABLE",
  "DONNEES_INVALIDES",
  "CONFLIT",
  "RESTAURANT_SUSPENDU",
  "FONCTIONNALITE_NON_INCLUSE",
  "LIMITE_ATTEINTE",
  "SERVICE_INDISPONIBLE",
  "ERREUR_INTERNE",
] as const;

export type CodeErreur = (typeof CODES_ERREUR)[number];

export interface ErreurApplication {
  code: CodeErreur;
  /** Message lisible par un restaurateur, en français. */
  message: string;
  /** Erreurs par champ de formulaire, quand il y en a. */
  champs?: Record<string, string>;
}

/** Format unique de réponse de toutes les actions serveur. */
export type Resultat<T> = { ok: true; donnees: T } | { ok: false; erreur: ErreurApplication };

export function succes<T>(donnees: T): Resultat<T> {
  return { ok: true, donnees };
}

export function echec(
  code: CodeErreur,
  message: string,
  champs?: Record<string, string>,
): Resultat<never> {
  return { ok: false, erreur: champs ? { code, message, champs } : { code, message } };
}

/** Transforme une erreur de validation Zod en erreur lisible, champ par champ. */
export function echecValidation(erreur: ZodError): Resultat<never> {
  const champs: Record<string, string> = {};
  for (const probleme of erreur.issues) {
    const cle = probleme.path.join(".") || "_";
    if (!(cle in champs)) champs[cle] = probleme.message;
  }
  return echec("DONNEES_INVALIDES", "Certaines informations sont invalides.", champs);
}

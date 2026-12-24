import type { ErreurApplication } from "@restoeat/shared";
import type { ZodError } from "zod";

/** État renvoyé par une action de formulaire (useActionState). */
export type EtatFormulaire = null | {
  ok: boolean;
  message?: string;
  erreur?: ErreurApplication;
  /** Valeurs saisies, renvoyées pour réafficher le formulaire après une erreur (jamais les mots de passe). */
  valeurs?: Record<string, string>;
};

/**
 * Valeurs à réafficher après une erreur. Une case décochée n'est pas envoyée par le
 * navigateur : les cases listées dans `cases` sont donc notées « on » ou « off ».
 */
export function valeursSaisies(
  formData: FormData,
  champs: readonly string[],
  cases: readonly string[] = [],
): Record<string, string> {
  const valeurs: Record<string, string> = {};
  for (const champ of champs) {
    const valeur = formData.get(champ);
    if (typeof valeur === "string") valeurs[champ] = valeur;
  }
  for (const caseACocher of cases) {
    valeurs[caseACocher] = formData.get(caseACocher) === "on" ? "on" : "off";
  }
  return valeurs;
}

export function erreurValidation(
  erreur: ZodError,
  valeurs?: Record<string, string>,
): EtatFormulaire {
  const champs: Record<string, string> = {};
  for (const probleme of erreur.issues) {
    const cle = probleme.path.join(".") || "_";
    if (!(cle in champs)) champs[cle] = probleme.message;
  }
  return erreurChamps(champs, valeurs);
}

/** Erreurs à afficher sous des champs précis, hors schéma (vérification en base par exemple). */
export function erreurChamps(
  champs: Record<string, string>,
  valeurs?: Record<string, string>,
): EtatFormulaire {
  return {
    ok: false,
    erreur: {
      code: "DONNEES_INVALIDES",
      message: "Certaines informations sont à corriger.",
      champs,
    },
    ...(valeurs ? { valeurs } : {}),
  };
}

export function erreurSimple(
  code: ErreurApplication["code"],
  message: string,
  valeurs?: Record<string, string>,
): EtatFormulaire {
  return { ok: false, erreur: { code, message }, ...(valeurs ? { valeurs } : {}) };
}

export function donneesFormulaire(formData: FormData): Record<string, unknown> {
  return Object.fromEntries(formData.entries());
}

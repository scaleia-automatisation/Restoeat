// Lecture d'un fichier d'environnement (restoeat.env) sans l'exécuter ni afficher les valeurs.
import { readFileSync } from "node:fs";

/** Analyse « CLE=valeur » ligne par ligne (guillemets retirés, commentaires ignorés). */
export function analyserEnv(texte) {
  const valeurs = {};
  for (const ligne of texte.split(/\r?\n/)) {
    const propre = ligne.trim();
    if (!propre || propre.startsWith("#")) continue;
    // « CLE=valeur » ou « CLE : valeur » (notes tenues à la main).
    const correspondance = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*[=:]/.exec(propre);
    if (!correspondance) continue;
    const egal = correspondance[0].length - 1;
    const cle = propre
      .slice(0, egal)
      .trim()
      .replace(/^export\s+/, "");
    let valeur = propre.slice(egal + 1).trim();
    if (
      valeur.length >= 2 &&
      ((valeur.startsWith('"') && valeur.endsWith('"')) ||
        (valeur.startsWith("'") && valeur.endsWith("'")))
    ) {
      valeur = valeur.slice(1, -1);
    }
    valeurs[cle] = valeur;
  }
  return valeurs;
}

/** Noms utilisés dans les notes du fondateur, ramenés aux noms attendus par l'application. */
export const ALIAS = {
  SUPABASE_PROJECT_URL: "NEXT_PUBLIC_SUPABASE_URL",
  SUPABASE_URL: "NEXT_PUBLIC_SUPABASE_URL",
  SUPABASE_PUBLISHABLE_KEY: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  SUPABASE_SECRET_KEYS: "SUPABASE_SECRET_KEY",
};

export function lireFichierEnv(chemin) {
  const valeurs = analyserEnv(readFileSync(chemin, "utf8"));
  for (const [alias, nom] of Object.entries(ALIAS)) {
    if (valeurs[alias] && !valeurs[nom]) valeurs[nom] = valeurs[alias];
  }
  return valeurs;
}

/** Domaine des e-mails par défaut (même valeur que DOMAINE_EMAIL_PAR_DEFAUT dans packages/shared). */
export const DOMAINE_EMAIL_PAR_DEFAUT = "eatresto.com";

/**
 * Règles de la production. Chaque règle renvoie null si tout va bien, sinon un message
 * qui ne contient jamais la valeur elle-même.
 */
export const REGLES_PRODUCTION = [
  [
    "NEXT_PUBLIC_SUPABASE_URL",
    true,
    (v) =>
      /^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(v)
        ? null
        : "doit être l'adresse https://<projet>.supabase.co",
  ],
  [
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    true,
    (v) =>
      v.startsWith("sb_publishable_") || v.split(".").length === 3
        ? null
        : "ne ressemble pas à une clé publique Supabase",
  ],
  [
    "SUPABASE_SECRET_KEY",
    true,
    (v) =>
      v.startsWith("sb_secret_") || v.split(".").length === 3
        ? null
        : "ne ressemble pas à une clé secrète Supabase",
  ],
  [
    "NEXT_PUBLIC_APP_URL",
    true,
    (v) =>
      /^https:\/\/[^/]+\/?$/.test(v) && !/localhost|127\.0\.0\.1/.test(v)
        ? null
        : "doit être l'adresse publique en https (sans localhost)",
  ],
  [
    "RESEND_API_KEY",
    true,
    (v) => (v.startsWith("re_") ? null : "ne ressemble pas à une clé Resend (re_…)"),
  ],
  [
    "EMAIL_DOMAINE",
    false,
    (v) =>
      /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(v.toLowerCase())
        ? null
        : "doit être un nom de domaine (ex. eatresto.com)",
  ],
  [
    "EMAIL_FROM",
    false,
    (v) =>
      /@/.test(v) && !/resend\.dev/.test(v)
        ? null
        : "doit être une adresse de votre domaine vérifié",
  ],
  [
    "STRIPE_SECRET_KEY",
    false,
    (v) =>
      v.startsWith("sk_live_") || v.startsWith("rk_live_")
        ? null
        : "n'est pas une clé Stripe en mode réel (sk_live_…)",
  ],
  [
    "STRIPE_WEBHOOK_SECRET",
    false,
    (v) =>
      v.startsWith("whsec_") ? null : "ne ressemble pas à un secret de webhook Stripe (whsec_…)",
  ],
  [
    "SENTRY_DSN",
    false,
    (v) => (/^https:\/\/.+@.+\/\d+$/.test(v) ? null : "ne ressemble pas à un DSN Sentry"),
  ],
  [
    "NEXT_PUBLIC_SENTRY_DSN",
    false,
    (v) => (/^https:\/\/.+@.+\/\d+$/.test(v) ? null : "ne ressemble pas à un DSN Sentry"),
  ],
  [
    "SUPABASE_DB_URL",
    false,
    (v) => (/^postgres(ql)?:\/\//.test(v) ? null : "doit commencer par postgresql://"),
  ],
];

/** Vérifie un jeu de variables : renvoie les problèmes et les avertissements, sans valeurs. */
export function verifierProduction(valeurs) {
  const problemes = [];
  const avertissements = [];
  for (const [cle, obligatoire, regle] of REGLES_PRODUCTION) {
    const valeur = valeurs[cle] ?? "";
    if (!valeur) {
      (obligatoire ? problemes : avertissements).push(
        `${cle} est absente${obligatoire ? "" : " (facultative)"}`,
      );
      continue;
    }
    const message = regle(valeur);
    if (message) problemes.push(`${cle} ${message}`);
  }
  const domaine = (valeurs.EMAIL_DOMAINE || DOMAINE_EMAIL_PAR_DEFAUT).toLowerCase();
  const domaineExpediteur = /@([^>\s]+)>?\s*$/.exec(valeurs.EMAIL_FROM ?? "")?.[1]?.toLowerCase();
  if (domaineExpediteur && domaineExpediteur !== domaine) {
    problemes.push(`EMAIL_FROM n'utilise pas le domaine des e-mails (${domaine})`);
  }
  if (Boolean(valeurs.STRIPE_SECRET_KEY) !== Boolean(valeurs.STRIPE_WEBHOOK_SECRET)) {
    problemes.push("STRIPE_SECRET_KEY et STRIPE_WEBHOOK_SECRET vont ensemble");
  }
  return { problemes, avertissements };
}

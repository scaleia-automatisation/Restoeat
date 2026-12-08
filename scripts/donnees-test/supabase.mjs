// Accès au projet Supabase pour les scripts de données de test (aucune valeur affichée).
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const racine = join(dirname(fileURLToPath(import.meta.url)), "../..");

export function lireConfiguration(env) {
  const url = (env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  const cleSecrete = env.SUPABASE_SECRET_KEY;
  const jeton = env.SUPABASE_ACCESS_TOKEN;
  const urlBase = env.SUPABASE_DB_URL;
  const ref = /^https:\/\/([a-z0-9]+)\.supabase\.co$/.exec(url)?.[1];
  const manquants = [
    !ref && "SUPABASE_PROJECT_URL (https://<projet>.supabase.co)",
    !cleSecrete && "SUPABASE_SECRET_KEYS",
    !jeton && !urlBase && "SUPABASE_ACCESS_TOKEN (ou SUPABASE_DB_URL)",
  ].filter(Boolean);
  if (manquants.length) {
    console.error(`Il manque dans le fichier de clés : ${manquants.join(", ")}`);
    process.exit(1);
  }
  if ((env.SENTRY_ENVIRONMENT ?? "").toLowerCase() === "production") {
    console.error("Ce fichier de clés est marqué production : données de test refusées.");
    process.exit(1);
  }
  return { url, cleSecrete, jeton, urlBase, ref };
}

/** Message d'erreur sans jamais recopier l'adresse de connexion à la base. */
function masquer(config, texte) {
  let propre = String(texte ?? "");
  if (config.urlBase) propre = propre.split(config.urlBase).join("<SUPABASE_DB_URL>");
  return propre.replace(/postgres(ql)?:\/\/[^\s"']+/g, "<SUPABASE_DB_URL>").slice(0, 400);
}

/** Exécute par la connexion directe (SUPABASE_DB_URL) avec la CLI Supabase : une seule instruction. */
function executerParConnexionDirecte(config, sql) {
  const dossier = mkdtempSync(join(tmpdir(), "restoeat-sql-"));
  const fichier = join(dossier, "requete.sql");
  writeFileSync(fichier, sql, { mode: 0o600 });
  try {
    const resultat = spawnSync(
      process.execPath,
      [
        join(racine, "node_modules/supabase/dist/supabase.js"),
        "db",
        "query",
        `--remote=${config.urlBase}`,
        "-f",
        fichier,
        "--output-format",
        "json",
        "--yes",
      ],
      { cwd: racine, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
    );
    let sortie = null;
    const lignes = String(resultat.stdout ?? "").split(/\r?\n/);
    for (const morceau of [resultat.stdout, ...lignes]) {
      try {
        sortie = JSON.parse(morceau);
        break;
      } catch {
        // pas du JSON : morceau suivant
      }
    }
    if (resultat.status !== 0 || !sortie || sortie._tag === "Error") {
      const message =
        sortie?.error?.message ?? `${resultat.stdout ?? ""} ${resultat.stderr ?? ""}`.trim();
      throw new Error(`base de données (connexion directe) : ${masquer(config, message)}`);
    }
    return sortie.rows ?? null;
  } finally {
    rmSync(dossier, { recursive: true, force: true });
  }
}

/**
 * Exécute du SQL sur la base du projet. Renvoie les lignes du dernier résultat.
 * Passe par l'API de gestion Supabase (SUPABASE_ACCESS_TOKEN) ; si le jeton manque ou est refusé,
 * par la connexion directe SUPABASE_DB_URL, qui n'accepte qu'UNE instruction (un bloc « do » ou
 * un « select ») : les scripts multi-instructions (creer.sql, effacer.sql) demandent le jeton.
 */
export async function executerSql(config, sql) {
  if (config.jeton) {
    const reponse = await fetch(
      `https://api.supabase.com/v1/projects/${config.ref}/database/query`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${config.jeton}`, "Content-Type": "application/json" },
        body: JSON.stringify({ query: sql }),
      },
    );
    const texte = await reponse.text();
    if (reponse.ok) {
      try {
        return JSON.parse(texte);
      } catch {
        return null;
      }
    }
    const refuse = reponse.status === 401 || reponse.status === 403;
    if (!(refuse && config.urlBase)) {
      let message = texte;
      try {
        message = JSON.parse(texte).message ?? texte;
      } catch {
        // réponse non JSON
      }
      throw new Error(
        `base de données (HTTP ${reponse.status}) : ${String(message).slice(0, 400)}` +
          (refuse ? " (jeton SUPABASE_ACCESS_TOKEN refusé : à renouveler)" : ""),
      );
    }
  }
  return executerParConnexionDirecte(config, sql);
}

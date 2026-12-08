// Accès au projet Supabase pour les scripts de données de test (aucune valeur affichée).

export function lireConfiguration(env) {
  const url = (env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  const cleSecrete = env.SUPABASE_SECRET_KEY;
  const jeton = env.SUPABASE_ACCESS_TOKEN;
  const ref = /^https:\/\/([a-z0-9]+)\.supabase\.co$/.exec(url)?.[1];
  const manquants = [
    !ref && "SUPABASE_PROJECT_URL (https://<projet>.supabase.co)",
    !cleSecrete && "SUPABASE_SECRET_KEYS",
    !jeton && "SUPABASE_ACCESS_TOKEN",
  ].filter(Boolean);
  if (manquants.length) {
    console.error(`Il manque dans le fichier de clés : ${manquants.join(", ")}`);
    process.exit(1);
  }
  if ((env.SENTRY_ENVIRONMENT ?? "").toLowerCase() === "production") {
    console.error("Ce fichier de clés est marqué production : données de test refusées.");
    process.exit(1);
  }
  return { url, cleSecrete, jeton, ref };
}

/** Exécute un script SQL sur la base du projet (API de gestion Supabase). Renvoie les lignes du dernier résultat. */
export async function executerSql(config, sql) {
  const reponse = await fetch(`https://api.supabase.com/v1/projects/${config.ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.jeton}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: sql }),
  });
  const texte = await reponse.text();
  if (!reponse.ok) {
    let message = texte;
    try {
      message = JSON.parse(texte).message ?? texte;
    } catch {
      // réponse non JSON
    }
    throw new Error(`base de données (HTTP ${reponse.status}) : ${String(message).slice(0, 400)}`);
  }
  try {
    return JSON.parse(texte);
  } catch {
    return null;
  }
}

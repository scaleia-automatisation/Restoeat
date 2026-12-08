#!/usr/bin/env node
// Crée les comptes et les restaurants de TEST sur le projet Supabase de restoeat.env.
// Aucune clé n'est affichée. Les mots de passe et codes employés sont écrits UNIQUEMENT dans
// comptes-test.txt, à côté de restoeat.env (hors du dépôt).
// Usage : node scripts/donnees-test/creer.mjs <chemin vers restoeat.env>
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { lireFichierEnv } from "../production/env.mjs";
import { COMPTES_TEST, codesEmployes, ficheAcces, motDePasse, preambuleSql } from "./comptes.mjs";
import { executerSql, lireConfiguration } from "./supabase.mjs";

const ici = dirname(fileURLToPath(import.meta.url));
const cheminEnv = process.argv[2] ?? "restoeat.env";
const env = lireFichierEnv(cheminEnv);
const config = lireConfiguration(env);
const versionCgu = /VERSION_CGU = "([^"]+)"/.exec(
  readFileSync(join(ici, "../../packages/shared/src/schemas/legal.ts"), "utf8"),
)[1];

const avecCode = COMPTES_TEST.filter((c) => c.code);
const codes = codesEmployes(avecCode.length);
const comptes = COMPTES_TEST.map((c) => ({
  ...c,
  motDePasse: motDePasse(),
  codeEmploye: c.code ? codes[avecCode.indexOf(c)] : null,
}));

const entetes = {
  apikey: config.cleSecrete,
  Authorization: `Bearer ${config.cleSecrete}`,
  "Content-Type": "application/json",
};
const crees = [];

async function annuler() {
  for (const id of crees) {
    await fetch(`${config.url}/auth/v1/admin/users/${id}`, {
      method: "DELETE",
      headers: entetes,
    }).catch(() => {});
  }
  if (crees.length) console.error(`Les ${crees.length} comptes déjà créés ont été retirés.`);
}

try {
  for (const c of comptes) {
    const reponse = await fetch(`${config.url}/auth/v1/admin/users`, {
      method: "POST",
      headers: entetes,
      body: JSON.stringify({
        email: c.emailConnexion,
        password: c.motDePasse,
        email_confirm: true,
        user_metadata: {
          prenom: c.prenom,
          nom: c.nom,
          donnees_test: true,
          cgu_version: versionCgu,
          ...(c.type ? { type: c.type } : {}),
        },
      }),
    });
    const corps = await reponse.json().catch(() => ({}));
    if (!reponse.ok || !corps.id) {
      const deja = corps.error_code === "email_exists" || reponse.status === 422;
      throw new Error(
        deja
          ? `Le compte ${c.email ?? c.identifiant} existe déjà : lancez d'abord effacer.mjs.`
          : `Création du compte ${c.email ?? c.identifiant} impossible (HTTP ${reponse.status}).`,
      );
    }
    crees.push(corps.id);
  }
  console.log(`${crees.length} comptes de connexion créés.`);

  const codesParCle = Object.fromEntries(
    comptes.filter((c) => c.code).map((c) => [c.cle, c.codeEmploye]),
  );
  const sql =
    "begin;\n" +
    preambuleSql(codesParCle) +
    readFileSync(join(ici, "creer.sql"), "utf8") +
    "\ncommit;\n";
  const resultat = await executerSql(config, sql);
  console.log("Restaurants de test créés :");
  for (const ligne of resultat ?? []) {
    console.log(
      `  ${ligne.restaurant} : formule ${ligne.formule}, ${ligne.produits} produits, ${ligne.employes} membres d'équipe, ${ligne.commandes} commandes`,
    );
  }
} catch (erreur) {
  console.error(`Échec : ${erreur.message}`);
  await annuler();
  process.exit(1);
}

const fiche = join(dirname(cheminEnv), "comptes-test.txt");
writeFileSync(fiche, ficheAcces(comptes, env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"), {
  mode: 0o600,
});
console.log(
  `Identifiants écrits dans : ${fiche} (gardez ce fichier pour vous, ne le commitez jamais).`,
);

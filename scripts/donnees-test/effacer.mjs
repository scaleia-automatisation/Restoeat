#!/usr/bin/env node
// Efface toutes les données de TEST (restaurants [TEST] et comptes de test) du projet Supabase.
// Usage : node scripts/donnees-test/effacer.mjs <chemin vers restoeat.env>
import { existsSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { lireFichierEnv } from "../production/env.mjs";
import { viderDossier } from "./stockage.mjs";
import { executerSql, lireConfiguration } from "./supabase.mjs";

const ici = dirname(fileURLToPath(import.meta.url));
const cheminEnv = process.argv[2] ?? "restoeat.env";
const config = lireConfiguration(lireFichierEnv(cheminEnv));

try {
  // Images des restaurants de test (logos, photos) : le stockage ne s'efface pas en SQL.
  const lignes = await executerSql(
    config,
    `select coalesce(json_agg(r.id), '[]'::json) as ids
    from public.restaurants r
    where r.nom like '[TEST]%' or exists (select 1 from auth.users u where u.id = r.cree_par
      and u.raw_user_meta_data ->> 'donnees_test' = 'true')`,
  );
  for (const id of lignes?.[0]?.ids ?? []) await viderDossier(config, id);
  const resultat = await executerSql(config, readFileSync(join(ici, "effacer.sql"), "utf8"));
  const bilan = resultat?.[0] ?? {};
  console.log(
    `Données de test effacées. Restants : ${bilan.restaurants_test_restants ?? "?"} restaurant(s), ${bilan.comptes_test_restants ?? "?"} compte(s).`,
  );
} catch (erreur) {
  console.error(`Échec : ${erreur.message}`);
  process.exit(1);
}
for (const nom of [
  "comptes-test.txt",
  "comptes-test.html",
  "comptes-test.csv",
  "comptes-demo.txt",
  "comptes-demo.csv",
  "comptes-demo.html",
]) {
  const fiche = join(dirname(cheminEnv), nom);
  if (existsSync(fiche)) {
    rmSync(fiche);
    console.log(`Fichier ${nom} supprimé.`);
  }
}

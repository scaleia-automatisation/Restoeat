#!/usr/bin/env node
// Efface toutes les données de TEST (restaurants [TEST] et comptes de test) du projet Supabase.
// Usage : node scripts/donnees-test/effacer.mjs <chemin vers restoeat.env>
import { existsSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { lireFichierEnv } from "../production/env.mjs";
import { executerSql, lireConfiguration } from "./supabase.mjs";

const ici = dirname(fileURLToPath(import.meta.url));
const cheminEnv = process.argv[2] ?? "restoeat.env";
const config = lireConfiguration(lireFichierEnv(cheminEnv));

try {
  const resultat = await executerSql(config, readFileSync(join(ici, "effacer.sql"), "utf8"));
  const bilan = resultat?.[0] ?? {};
  console.log(
    `Données de test effacées. Restants : ${bilan.restaurants_test_restants ?? "?"} restaurant(s), ${bilan.comptes_test_restants ?? "?"} compte(s).`,
  );
} catch (erreur) {
  console.error(`Échec : ${erreur.message}`);
  process.exit(1);
}
for (const nom of ["comptes-test.txt", "comptes-test.html", "comptes-test.csv"]) {
  const fiche = join(dirname(cheminEnv), nom);
  if (existsSync(fiche)) {
    rmSync(fiche);
    console.log(`Fichier ${nom} supprimé.`);
  }
}

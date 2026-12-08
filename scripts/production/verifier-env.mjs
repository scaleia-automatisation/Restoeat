#!/usr/bin/env node
// Vérifie le fichier de clés avant une mise en production, sans jamais afficher une valeur.
// Usage : node scripts/production/verifier-env.mjs [chemin vers restoeat.env]
import { existsSync } from "node:fs";
import { lireFichierEnv, verifierProduction } from "./env.mjs";

const chemin = process.argv[2] ?? "restoeat.env";
if (!existsSync(chemin)) {
  console.error(`Fichier introuvable : ${chemin}`);
  process.exit(1);
}
const { problemes, avertissements } = verifierProduction(lireFichierEnv(chemin));
for (const a of avertissements) console.log(`Attention : ${a}`);
for (const p of problemes) console.log(`À corriger : ${p}`);
if (problemes.length === 0) console.log("Fichier de clés prêt pour la production.");
process.exit(problemes.length === 0 ? 0 : 1);

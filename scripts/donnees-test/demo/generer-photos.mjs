#!/usr/bin/env node
// Génère avec l'API d'images d'OpenAI les visuels des restaurants de démonstration :
// image de profil (logo), bannière (couverture) et une photo par produit de la carte.
// Les JPEG sont écrits dans scripts/donnees-test/demo/images/<restaurant>/ et versionnés :
// le seed (demo.mjs) n'a besoin de rien d'autre. Une image déjà présente n'est pas régénérée
// (donc pas refacturée), sauf avec --remplacer.
// La clé OPENAI_API_KEY est lue dans restoeat.env et n'est jamais affichée.
// Modèle : --modele=<id>, sinon OPENAI_IMAGE_MODEL du fichier, sinon le modèle d'image « mini »
// le plus récent proposé par le compte (le moins cher).
// Usage : node scripts/donnees-test/demo/generer-photos.mjs <chemin vers restoeat.env>
//           [--modele=<id>] [--qualite=low|medium|high] [--remplacer] [--seulement=<cle restaurant>]
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { lireFichierEnv } from "../../production/env.mjs";
import { invite } from "./invites.mjs";
import { RESTAURANTS_DEMO, visuelsDemo } from "./restaurants.mjs";

const ici = dirname(fileURLToPath(import.meta.url));
const racine = join(ici, "../../..");
const dossierImages = join(ici, "images");

const options = Object.fromEntries(
  process.argv
    .slice(3)
    .map((a) => /^--([a-z]+)(?:=(.*))?$/.exec(a))
    .filter(Boolean)
    .map((m) => [m[1], m[2] ?? true]),
);
const env = lireFichierEnv(process.argv[2] ?? "restoeat.env");
const cle = env.OPENAI_API_KEY;
if (!cle) {
  console.error("Il manque OPENAI_API_KEY dans le fichier de clés.");
  process.exit(1);
}
const qualite = options.qualite ?? "medium";
if (!["low", "medium", "high"].includes(qualite)) {
  console.error("--qualite : low, medium ou high.");
  process.exit(1);
}

// sharp est installé avec Next.js (dépendance de l'application web), pas à la racine.
function chargerSharp() {
  const pnpm = join(racine, "node_modules/.pnpm");
  const paquet = readdirSync(pnpm).find((d) => d.startsWith("sharp@"));
  if (!paquet) throw new Error("sharp introuvable : lancez d'abord pnpm install");
  return createRequire(join(pnpm, paquet, "node_modules/sharp/package.json"))("sharp");
}
const sharp = chargerSharp();

const entetes = { Authorization: `Bearer ${cle}`, "Content-Type": "application/json" };

async function choisirModele() {
  const impose = options.modele ?? env.OPENAI_IMAGE_MODEL;
  if (typeof impose === "string" && impose) return impose;
  const reponse = await fetch("https://api.openai.com/v1/models", { headers: entetes });
  if (!reponse.ok) throw new Error(`Liste des modèles OpenAI illisible (HTTP ${reponse.status})`);
  const ids = (await reponse.json()).data.map((m) => m.id);
  const images = ids.filter((id) => /^gpt-image/.test(id));
  // Le moins cher : un modèle « mini », le plus récent ; sans date de version de préférence.
  const minis = images
    .filter((id) => /mini/.test(id))
    .sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
  const choisi = minis.find((id) => !/\d{4}-\d{2}-\d{2}$/.test(id)) ?? minis[0];
  if (!choisi) {
    throw new Error(
      `Aucun modèle d'image « mini » sur ce compte. Modèles d'image : ${images.join(", ") || "aucun"}. Indiquez --modele=<id>.`,
    );
  }
  return choisi;
}

const FORMATS = {
  profil: { taille: "1024x1024", largeur: 512, hauteur: 512 },
  banniere: { taille: "1536x1024", largeur: 1200, hauteur: 400 },
  produit: { taille: "1024x1024", largeur: 800, hauteur: 600 },
};

async function generer(modele, restaurant, visuel) {
  const format = FORMATS[visuel.type];
  const reponse = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: entetes,
    body: JSON.stringify({
      model: modele,
      prompt: invite(restaurant, visuel),
      size: format.taille,
      quality: qualite,
      n: 1,
    }),
  });
  const corps = await reponse.json().catch(() => ({}));
  if (!reponse.ok) {
    throw new Error(
      `${visuel.fichier} : HTTP ${reponse.status} ${String(corps.error?.message ?? "").slice(0, 200)}`,
    );
  }
  const image = corps.data?.[0];
  const octets = image?.b64_json
    ? Buffer.from(image.b64_json, "base64")
    : image?.url
      ? Buffer.from(await (await fetch(image.url)).arrayBuffer())
      : null;
  if (!octets) throw new Error(`${visuel.fichier} : aucune image reçue`);
  const cible = join(dossierImages, visuel.fichier);
  mkdirSync(dirname(cible), { recursive: true });
  const jpeg = await sharp(octets)
    .resize({ width: format.largeur, height: format.hauteur, fit: "cover" })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
  writeFileSync(cible, jpeg);
}

const modele = await choisirModele();
const travaux = RESTAURANTS_DEMO.filter((r) => !options.seulement || r.cle === options.seulement)
  .flatMap((r) => visuelsDemo(r).map((v) => ({ r, v })))
  .filter(({ v }) => options.remplacer || !existsSync(join(dossierImages, v.fichier)));
console.log(`Modèle ${modele}, qualité ${qualite} : ${travaux.length} image(s) à générer.`);

let faites = 0;
const echecs = [];
// Quatre requêtes à la fois : rapide sans dépasser les limites de débit courantes.
async function ouvrier() {
  while (travaux.length) {
    const { r, v } = travaux.shift();
    try {
      await generer(modele, r, v);
      faites++;
      console.log(`  ✓ ${v.fichier}`);
    } catch (erreur) {
      echecs.push(erreur.message);
      console.error(`  ✗ ${erreur.message}`);
    }
  }
}
await Promise.all(Array.from({ length: 4 }, ouvrier));
console.log(`${faites} image(s) écrite(s) dans ${dossierImages}.`);
if (echecs.length) {
  console.error(`${echecs.length} échec(s) : relancez le script, il ne refait que les manquantes.`);
  process.exit(1);
}

#!/usr/bin/env node
// (Re)crée les 4 restaurants de DÉMONSTRATION de la marketplace (Dakar, Abidjan, Douala, Lomé)
// sur le projet Supabase de restoeat.env : comptes propriétaires, cartes, logos, couvertures,
// produits vedettes et bannière. Rejouable : la démonstration précédente est d'abord effacée
// (et elle seule : les restaurants [TEST] et les autres comptes de test ne bougent pas).
// Aucune clé n'est affichée. Les mots de passe sont écrits UNIQUEMENT dans comptes-demo.txt
// (et .csv, .html), à côté de restoeat.env, hors du dépôt.
// Usage : node scripts/donnees-test/demo/demo.mjs <chemin vers restoeat.env>
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { lireFichierEnv } from "../../production/env.mjs";
import { motDePasse } from "../comptes.mjs";
import { deposerImage, viderDossier } from "../stockage.mjs";
import { executerSql, lireConfiguration } from "../supabase.mjs";
import { ficheDemo, tableauCsvDemo, tableauHtmlDemo } from "./fiche.mjs";
import { RESTAURANTS_DEMO, visuelsDemo } from "./restaurants.mjs";
import { SQL_BILAN_DEMO, sqlCreationDemo } from "./sql.mjs";

const ici = dirname(fileURLToPath(import.meta.url));
const cheminEnv = process.argv[2] ?? "restoeat.env";
const env = lireFichierEnv(cheminEnv);
const config = lireConfiguration(env);
const versionCgu = /VERSION_CGU = "([^"]+)"/.exec(
  readFileSync(join(ici, "../../../packages/shared/src/schemas/legal.ts"), "utf8"),
)[1];
const entetes = { apikey: config.cleSecrete, Authorization: `Bearer ${config.cleSecrete}` };

async function premiereLigne(sql) {
  const lignes = await executerSql(config, sql);
  return lignes?.[0] ?? {};
}

async function effacerDemo() {
  const { ids } = await premiereLigne(`select coalesce(json_agg(r.id), '[]'::json) as ids
    from public.restaurants r join auth.users u on u.id = r.cree_par
    where u.raw_user_meta_data ->> 'donnees_test' = 'true' and u.raw_user_meta_data ->> 'demo' = 'true'`);
  for (const id of ids ?? []) await viderDossier(config, id);
  await executerSql(config, readFileSync(join(ici, "effacer-demo.sql"), "utf8"));
  return (ids ?? []).length;
}

// Tous les visuels doivent exister avant de toucher à la base (generer-photos.mjs).
const dossierImages = join(ici, "images");
const manquants = RESTAURANTS_DEMO.flatMap(visuelsDemo).filter(
  (v) => !existsSync(join(dossierImages, v.fichier)),
);
if (manquants.length) {
  console.error(
    `${manquants.length} visuel(s) manquant(s), dont ${manquants[0].fichier} : lancez d'abord generer-photos.mjs.`,
  );
  process.exit(1);
}

const comptes = RESTAURANTS_DEMO.map((r) => ({
  restaurant: r,
  email: r.proprietaire.email,
  prenom: r.proprietaire.prenom,
  nom: r.proprietaire.nom,
  motDePasse: motDePasse(),
}));

try {
  const anciens = await effacerDemo();
  if (anciens) console.log(`Démonstration précédente effacée (${anciens} restaurants).`);

  for (const c of comptes) {
    const reponse = await fetch(`${config.url}/auth/v1/admin/users`, {
      method: "POST",
      headers: { ...entetes, "Content-Type": "application/json" },
      body: JSON.stringify({
        email: c.email,
        password: c.motDePasse,
        email_confirm: true,
        user_metadata: {
          prenom: c.prenom,
          nom: c.nom,
          donnees_test: true,
          demo: true,
          cgu_version: versionCgu,
        },
      }),
    });
    if (!reponse.ok) {
      const corps = await reponse.json().catch(() => ({}));
      throw new Error(
        corps.error_code === "email_exists"
          ? `Le compte ${c.email} existe déjà sans être marqué démonstration : retirez-le d'abord.`
          : `Création du compte ${c.email} impossible (HTTP ${reponse.status}).`,
      );
    }
  }
  console.log(`${comptes.length} comptes propriétaires créés.`);

  await executerSql(config, sqlCreationDemo(RESTAURANTS_DEMO));
  const { restaurants } = await premiereLigne(SQL_BILAN_DEMO);

  for (const r of RESTAURANTS_DEMO) {
    const cree = restaurants.find((x) => x.nom === r.nom);
    if (!cree) throw new Error(`${r.nom} n'a pas été créé.`);
    for (const visuel of visuelsDemo(r)) {
      await deposerImage(config, `${cree.id}/${visuel.depot}`, join(dossierImages, visuel.fichier));
    }
    console.log(
      `  ${cree.nom} (${cree.ville}, ${cree.devise}) : ${cree.produits} produits, vedette « ${cree.vedette} », abonnement ${cree.abonnement}, /restaurants/${cree.slug}`,
    );
  }
  for (const c of comptes) {
    c.slug = restaurants.find((x) => x.nom === c.restaurant.nom).slug;
  }
} catch (erreur) {
  console.error(`Échec : ${erreur.message}`);
  try {
    await effacerDemo();
    console.error("La démonstration partielle a été retirée.");
  } catch {
    console.error("Relancez ce script : il efface d'abord la démonstration partielle.");
  }
  process.exit(1);
}

const adresseApp = env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
const dossier = dirname(cheminEnv);
writeFileSync(join(dossier, "comptes-demo.txt"), ficheDemo(comptes, adresseApp), { mode: 0o600 });
writeFileSync(join(dossier, "comptes-demo.csv"), tableauCsvDemo(comptes), { mode: 0o600 });
writeFileSync(join(dossier, "comptes-demo.html"), tableauHtmlDemo(comptes, adresseApp), {
  mode: 0o600,
});
console.log(
  `Identifiants écrits dans ${join(dossier, "comptes-demo.txt")} (et .csv, .html) : gardez-les pour vous, ne les commitez jamais.`,
);

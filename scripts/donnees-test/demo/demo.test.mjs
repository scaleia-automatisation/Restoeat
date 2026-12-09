import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { tableauCsvDemo, tableauHtmlDemo } from "./fiche.mjs";
import { invite } from "./invites.mjs";
import {
  cleProduit,
  DOMAINE_DEMO,
  produitVedette,
  RESTAURANTS_DEMO,
  visuelsDemo,
} from "./restaurants.mjs";
import { sqlCreationDemo, texteSql } from "./sql.mjs";

const ici = dirname(fileURLToPath(import.meta.url));

test("quatre restaurants distincts, dans quatre villes du marché visé", () => {
  assert.equal(RESTAURANTS_DEMO.length, 4);
  assert.equal(new Set(RESTAURANTS_DEMO.map((r) => r.nom)).size, 4);
  assert.equal(new Set(RESTAURANTS_DEMO.map((r) => r.ville)).size, 4);
  for (const r of RESTAURANTS_DEMO) {
    assert.ok(["XOF", "XAF"].includes(r.devise), `${r.nom} : franc CFA attendu`);
    assert.ok(r.cuisines.length >= 1 && r.cuisines.length <= 3, `${r.nom} : 1 à 3 cuisines`);
    assert.ok(r.proprietaire.email.endsWith(`@${DOMAINE_DEMO}`));
  }
});

test("un produit vedette par restaurant, à prix entier positif", () => {
  for (const r of RESTAURANTS_DEMO) {
    const vedette = produitVedette(r);
    assert.ok(Number.isInteger(vedette.prix) && vedette.prix > 0);
  }
});

test("visuels : profil, bannière et une photo par produit, chemins uniques", () => {
  const fichiers = RESTAURANTS_DEMO.flatMap(visuelsDemo).map((v) => v.fichier);
  assert.equal(new Set(fichiers).size, fichiers.length);
  for (const r of RESTAURANTS_DEMO) {
    const visuels = visuelsDemo(r);
    const produits = r.carte.flatMap((c) => c.produits);
    assert.equal(visuels.filter((v) => v.type === "profil").length, 1);
    assert.equal(visuels.filter((v) => v.type === "banniere").length, 1);
    assert.equal(visuels.filter((v) => v.type === "produit").length, produits.length);
    for (const v of visuels) assert.match(v.depot, /^[a-z0-9/-]+\.jpg$/, v.depot);
  }
  assert.equal(cleProduit("Thiéboudienne"), "thieboudienne");
  assert.equal(cleProduit("Jus d'ananas frais"), "jus-d-ananas-frais");
});

test("les descriptions d'images nomment le plat et interdisent le texte", () => {
  const r = RESTAURANTS_DEMO[0];
  for (const v of visuelsDemo(r)) {
    const texte = invite(r, v);
    assert.match(texte, /no text/i);
    if (v.type === "produit") assert.ok(texte.includes(v.nom));
  }
});

test("chaque visuel est présent dans images/ (generer-photos.mjs)", () => {
  for (const v of RESTAURANTS_DEMO.flatMap(visuelsDemo)) {
    assert.ok(existsSync(join(ici, "images", v.fichier)), `${v.fichier} manquant`);
  }
});

test("les textes sont échappés dans le SQL", () => {
  assert.equal(texteSql("Sauce d'arachide"), "'Sauce d''arachide'");
  assert.equal(texteSql(null), "null");
  assert.throws(() => texteSql(Number.NaN));
  const sql = sqlCreationDemo(RESTAURANTS_DEMO);
  assert.ok(sql.startsWith("do $demo$"));
  assert.ok(sql.trimEnd().endsWith("$demo$;"), "un seul bloc");
  assert.ok(sql.includes("'Le Cèdre de Lomé'"));
  assert.ok(sql.includes("resto || '/produits/thieboudienne.jpg'"), "photo de chaque produit");
  assert.equal((sql.match(/insert into public\.mises_en_avant/g) ?? []).length, 4);
  assert.equal(
    (sql.match(/set produit_vedette_id = vedette/g) ?? []).length,
    4,
    "choisi par le restaurant",
  );
});

test("le SQL refuse un prix qui n'est pas un entier", () => {
  const faux = structuredClone(RESTAURANTS_DEMO[0]);
  faux.carte[0].produits[0][2] = 12.5;
  assert.throws(() => sqlCreationDemo([faux]), /entier/);
});

test("les fiches d'accès échappent le HTML et lisent les accents dans Excel", () => {
  const comptes = [
    {
      restaurant: RESTAURANTS_DEMO[0],
      email: "a@test.restoeat.local",
      motDePasse: '<b>x"y',
      slug: "chez-fatou",
    },
  ];
  const html = tableauHtmlDemo(comptes, "http://localhost:3000");
  assert.ok(html.includes("&lt;b&gt;x&quot;y"));
  assert.ok(!html.includes("<b>x"));
  const csv = tableauCsvDemo(comptes);
  assert.ok(csv.startsWith("﻿"));
  assert.ok(csv.includes('"<b>x""y"'));
});

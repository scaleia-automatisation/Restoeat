import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { tableauCsvDemo, tableauHtmlDemo } from "./fiche.mjs";
import { DOMAINE_DEMO, produitVedette, RESTAURANTS_DEMO } from "./restaurants.mjs";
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

test("chaque restaurant a son logo, sa couverture et son visuel vedette en PNG", () => {
  for (const r of RESTAURANTS_DEMO) {
    for (const image of ["logo", "couverture", "vedette"]) {
      assert.ok(existsSync(join(ici, "images", `${r.cle}-${image}.png`)), `${r.cle}-${image}.png`);
    }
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

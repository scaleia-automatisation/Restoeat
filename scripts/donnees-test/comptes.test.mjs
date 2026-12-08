import assert from "node:assert/strict";
import { test } from "node:test";
import { COMPTES_TEST, codesEmployes, ficheAcces, motDePasse, preambuleSql } from "./comptes.mjs";

test("dix comptes de test, tous reconnaissables", () => {
  assert.equal(COMPTES_TEST.length, 10);
  for (const c of COMPTES_TEST) {
    assert.match(c.emailConnexion, /@(test|employes)\.restoeat\.local$/);
    if (c.identifiant) assert.match(c.identifiant, /^test-/);
  }
});

test("mots de passe solides et différents", () => {
  const vus = new Set();
  for (let i = 0; i < 50; i++) {
    const m = motDePasse();
    assert.equal(m.length, 16);
    assert.match(m, /[a-z]/);
    assert.match(m, /[A-Z]/);
    assert.match(m, /[0-9]/);
    assert.match(m, /[!@#%*\-_+]/);
    vus.add(m);
  }
  assert.equal(vus.size, 50);
});

test("codes employés uniques et non triviaux", () => {
  const codes = codesEmployes(7);
  assert.equal(new Set(codes).size, 7);
  for (const c of codes) {
    assert.match(c, /^\d{4}$/);
    assert.notEqual(new Set(c).size, 1);
    assert.ok(
      !["0123", "1234", "2345", "3456", "4567", "5678", "6789", "9876", "4321"].includes(c),
    );
  }
});

test("le préambule SQL refuse toute valeur inattendue", () => {
  assert.match(preambuleSql({ caisse: "4821" }), /\('caisse', '4821'\)/);
  assert.throws(() => preambuleSql({ caisse: "1'; drop" }));
  assert.throws(() => preambuleSql({ "x'": "1234" }));
});

test("la fiche d'accès contient chaque compte", () => {
  const comptes = COMPTES_TEST.map((c) => ({
    ...c,
    motDePasse: "Secret-123",
    codeEmploye: c.code ? "4821" : null,
  }));
  const fiche = ficheAcces(comptes, "http://localhost:3000");
  for (const c of COMPTES_TEST) assert.ok(fiche.includes(c.email ?? c.identifiant));
  assert.ok(fiche.includes("http://localhost:3000/connexion"));
});

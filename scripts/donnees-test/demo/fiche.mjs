// Fiches d'accès des comptes de démonstration (texte, CSV pour Excel, HTML), gardées HORS du dépôt.
import { produitVedette } from "./restaurants.mjs";

const ROLE = "Propriétaire";
const DEVISE = { XOF: "FCFA", XAF: "FCFA" };

function prixVedette(r) {
  const { nom, prix } = produitVedette(r);
  return `${nom} (${prix.toLocaleString("fr-FR").replace(/\s/g, " ")} ${DEVISE[r.devise] ?? r.devise})`;
}

export function ficheDemo(comptes, adresseApp) {
  const lignes = [
    "RESTOEAT - COMPTES DES RESTAURANTS DE DÉMONSTRATION (NE PAS PARTAGER, NE PAS COMMITER)",
    `Créés le ${new Date().toLocaleString("fr-FR")}`,
    `Connexion : ${adresseApp}/connexion`,
    "",
    "Recréer la démonstration (nouveaux mots de passe) :",
    "  node scripts/donnees-test/demo/demo.mjs <chemin vers restoeat.env>",
    "",
  ];
  for (const c of comptes) {
    lignes.push(`- ${ROLE} de « ${c.restaurant.nom} » (${c.restaurant.ville})`);
    lignes.push(`    Se connecter avec : ${c.email}`);
    lignes.push(`    Mot de passe      : ${c.motDePasse}`);
    lignes.push(`    Vitrine           : ${adresseApp}/restaurants/${c.slug ?? ""}`);
    lignes.push(`    Produit vedette   : ${prixVedette(c.restaurant)}`);
    lignes.push("");
  }
  lignes.push(
    "À savoir :",
    "- Les e-mails @test.restoeat.local n'existent pas : « mot de passe oublié » ne marche pas.",
    "- Ces restaurants sont aussi effacés par scripts/donnees-test/effacer.mjs.",
  );
  return lignes.join("\n") + "\n";
}

const champCsv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;

export function tableauCsvDemo(comptes) {
  const entete = [
    "Rôle",
    "Se connecter avec",
    "Mot de passe",
    "Restaurant",
    "Ville",
    "Produit vedette",
  ];
  const lignes = comptes.map((c) =>
    [ROLE, c.email, c.motDePasse, c.restaurant.nom, c.restaurant.ville, prixVedette(c.restaurant)]
      .map(champCsv)
      .join(";"),
  );
  // BOM pour qu'Excel lise les accents ; « ; » comme séparateur (Excel en français).
  return "﻿" + [entete.join(";"), ...lignes].join("\r\n") + "\r\n";
}

const html = (v) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export function tableauHtmlDemo(comptes, adresseApp) {
  const lignes = comptes
    .map(
      (c, i) =>
        `<tr><td>${i + 1}</td><td>${ROLE}</td><td class="m">${html(c.email)}</td><td class="m">${html(c.motDePasse)}</td><td><a href="${html(`${adresseApp}/restaurants/${c.slug ?? ""}`)}">${html(c.restaurant.nom)}</a></td><td>${html(c.restaurant.ville)}</td><td>${html(prixVedette(c.restaurant))}</td></tr>`,
    )
    .join("\n");
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>Eatresto – comptes de démonstration</title>
<style>body{font-family:system-ui,Segoe UI,sans-serif;margin:32px;color:#1c1c1c}h1{font-size:20px}
p{color:#555;font-size:14px}table{border-collapse:collapse;font-size:16px}
th,td{border:1px solid #ddd;padding:8px 12px;text-align:left}th{background:#f4f1ec}
td.m{font-family:Consolas,monospace}tr:nth-child(even) td{background:#fafafa}</style></head><body>
<h1>Eatresto – comptes des restaurants de démonstration</h1>
<p>Connexion : <a href="${html(adresseApp)}/connexion">${html(adresseApp)}/connexion</a><br><strong>Données de test, ne pas partager.</strong></p>
<table><thead><tr><th>#</th><th>Rôle</th><th>Se connecter avec</th><th>Mot de passe</th><th>Restaurant</th><th>Ville</th><th>Produit vedette</th></tr></thead><tbody>
${lignes}
</tbody></table></body></html>
`;
}

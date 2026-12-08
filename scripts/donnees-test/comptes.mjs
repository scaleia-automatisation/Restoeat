// Comptes de TEST : liste, mots de passe et codes employés générés au hasard,
// et fiche d'accès écrite HORS du dépôt (jamais commitée).
import { randomInt } from "node:crypto";

export const DOMAINE_TEST = "test.restoeat.local";
export const DOMAINE_IDENTIFIANTS = "employes.restoeat.local"; // = DOMAINE_COMPTES_IDENTIFIANT

/** cle : nom utilisé dans creer.sql ; code : a-t-il un code employé (4 chiffres). */
export const COMPTES_TEST = [
  {
    cle: "admin",
    email: `admin@${DOMAINE_TEST}`,
    prenom: "Admin",
    nom: "Test",
    role: "Super Admin (plateforme)",
    code: false,
  },
  {
    cle: "proprietaire",
    email: `proprietaire@${DOMAINE_TEST}`,
    prenom: "Paul",
    nom: "Propriétaire",
    role: "Propriétaire du Bistrot",
    code: true,
  },
  {
    cle: "gerant",
    email: `gerant@${DOMAINE_TEST}`,
    prenom: "Gaëlle",
    nom: "Gérante",
    role: "Administrateur du Bistrot",
    code: true,
  },
  {
    cle: "responsable",
    email: `responsable@${DOMAINE_TEST}`,
    prenom: "Rémi",
    nom: "Responsable",
    role: "Responsable de salle (ouvre et clôture la caisse)",
    code: true,
  },
  {
    cle: "carte",
    email: `carte@${DOMAINE_TEST}`,
    prenom: "Camille",
    nom: "Carte",
    role: "Gestionnaire de la carte",
    code: true,
  },
  {
    cle: "caisse",
    identifiant: "test-caisse",
    prenom: "Cléa",
    nom: "Caissière",
    role: "Caissier (sans e-mail)",
    code: true,
  },
  {
    cle: "serveur",
    identifiant: "test-serveur",
    prenom: "Sam",
    nom: "Serveur",
    role: "Serveur (sans e-mail)",
    code: true,
  },
  {
    cle: "cuisine",
    identifiant: "test-cuisine",
    prenom: "Kenza",
    nom: "Cuisinière",
    role: "Cuisinier (sans e-mail)",
    code: true,
  },
  {
    cle: "proprietaire2",
    email: `proprietaire2@${DOMAINE_TEST}`,
    prenom: "Pia",
    nom: "Pizzeria",
    role: "Propriétaire de la Pizzeria (formule Essentielle)",
    code: false,
  },
  {
    cle: "client",
    email: `client@${DOMAINE_TEST}`,
    prenom: "Claire",
    nom: "Cliente",
    role: "Client de la marketplace",
    code: false,
    type: "client",
  },
].map((c) => ({ ...c, emailConnexion: c.email ?? `${c.identifiant}@${DOMAINE_IDENTIFIANTS}` }));

const MINUSCULES = "abcdefghijkmnpqrstuvwxyz";
const MAJUSCULES = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const CHIFFRES = "23456789";
const SYMBOLES = "!@#%*-_+";

/** Mot de passe de 16 caractères, avec au moins une minuscule, une majuscule, un chiffre et un symbole. */
export function motDePasse(tirage = randomInt) {
  const tous = MINUSCULES + MAJUSCULES + CHIFFRES + SYMBOLES;
  const caracteres = [MINUSCULES, MAJUSCULES, CHIFFRES, SYMBOLES].map((s) => s[tirage(s.length)]);
  while (caracteres.length < 16) caracteres.push(tous[tirage(tous.length)]);
  for (let i = caracteres.length - 1; i > 0; i--) {
    const j = tirage(i + 1);
    [caracteres[i], caracteres[j]] = [caracteres[j], caracteres[i]];
  }
  return caracteres.join("");
}

/** Codes employés à 4 chiffres, tous différents et jamais triviaux (1111, 1234...). */
export function codesEmployes(nombre, tirage = randomInt) {
  const codes = new Set();
  while (codes.size < nombre) {
    const code = String(tirage(10000)).padStart(4, "0");
    const chiffres = [...code].map(Number);
    const identiques = new Set(chiffres).size === 1;
    const suite = chiffres.every((c, i) => i === 0 || c === chiffres[i - 1] + 1);
    const suiteInverse = chiffres.every((c, i) => i === 0 || c === chiffres[i - 1] - 1);
    if (!identiques && !suite && !suiteInverse) codes.add(code);
  }
  return [...codes];
}

/** Tête du fichier SQL : la table temporaire des codes employés lue par creer.sql. */
export function preambuleSql(codes) {
  const lignes = Object.entries(codes).map(([cle, code]) => {
    if (!/^[a-z0-9]+$/.test(cle) || !/^\d{4,6}$/.test(code))
      throw new Error("Code employé invalide");
    return `('${cle}', '${code}')`;
  });
  return (
    "create temporary table codes_test (cle text primary key, code text not null);\n" +
    `insert into codes_test (cle, code) values ${lignes.join(", ")};\n`
  );
}

/** Fiche d'accès lisible par le fondateur (gardée hors du dépôt). */
export function ficheAcces(comptes, adresseApp) {
  const lignes = [
    "RESTOEAT - COMPTES DE TEST (NE PAS PARTAGER, NE PAS COMMITER)",
    `Créés le ${new Date().toLocaleString("fr-FR")}`,
    `Connexion : ${adresseApp}/connexion`,
    "",
    "Toutes ces données sont marquées « TEST » et s'effacent avec :",
    "  node scripts/donnees-test/effacer.mjs <chemin vers restoeat.env>",
    "",
  ];
  for (const c of comptes) {
    lignes.push(`- ${c.role}`);
    lignes.push(`    Se connecter avec : ${c.email ?? c.identifiant}`);
    lignes.push(`    Mot de passe      : ${c.motDePasse}`);
    if (c.codeEmploye) lignes.push(`    Code employé      : ${c.codeEmploye}`);
    lignes.push("");
  }
  lignes.push(
    "À savoir :",
    "- Super Admin : à la première connexion, l'application demande d'activer la double",
    "  authentification (application Google Authenticator, Microsoft Authenticator...).",
    "- Les e-mails @test.restoeat.local n'existent pas : « mot de passe oublié » ne marche pas",
    "  pour eux. Gardez ce fichier.",
    "- Restaurants : « [TEST] Le Bistrot Démo » (Premium, tout configuré) et",
    "  « [TEST] Pizzeria Essai » (Essentielle, mise en service à faire). Prix en francs CFA.",
    "- Les imprimantes du Bistrot ont des adresses fictives : les impressions resteront en erreur",
    "  tant qu'une vraie imprimante n'est pas branchée.",
  );
  return lignes.join("\n") + "\n";
}

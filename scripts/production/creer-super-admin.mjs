#!/usr/bin/env node
// Crée le premier compte Super Admin de la production (à lancer une seule fois).
// Les clés sont lues dans restoeat.env et ne sont jamais affichées. Aucun mot de passe n'est créé :
// la personne choisit le sien avec « Mot de passe oublié », puis se connecte avec le code
// à 6 chiffres reçu par e-mail (double authentification obligatoire pour l'administration).
// Usage : node scripts/production/creer-super-admin.mjs <email> <prénom> <nom> [chemin vers restoeat.env]
import { lireFichierEnv } from "./env.mjs";

const [email, prenom, nom, chemin = "restoeat.env"] = process.argv.slice(2);
if (!email || !prenom || !nom || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error(
    "Usage : node scripts/production/creer-super-admin.mjs <email> <prénom> <nom> [restoeat.env]",
  );
  process.exit(1);
}
const env = lireFichierEnv(chemin);
const url = (env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
const cle = env.SUPABASE_SECRET_KEY;
if (!url || !cle) {
  console.error(
    "NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SECRET_KEY doivent être dans le fichier de clés.",
  );
  process.exit(1);
}
const entetes = { apikey: cle, Authorization: `Bearer ${cle}`, "Content-Type": "application/json" };

const reponse = await fetch(`${url}/auth/v1/admin/users`, {
  method: "POST",
  headers: entetes,
  body: JSON.stringify({
    email: email.toLowerCase(),
    email_confirm: true,
    user_metadata: { prenom, nom },
  }),
});
const utilisateur = await reponse.json().catch(() => ({}));
if (!reponse.ok || !utilisateur.id) {
  console.error(
    `Création du compte impossible (HTTP ${reponse.status}) : ${utilisateur.msg ?? utilisateur.message ?? "erreur inconnue"}`,
  );
  process.exit(1);
}
const role = await fetch(`${url}/rest/v1/utilisateurs_roles`, {
  method: "POST",
  headers: { ...entetes, Prefer: "return=minimal" },
  body: JSON.stringify({ utilisateur_id: utilisateur.id, role: "super_admin" }),
});
if (!role.ok) {
  console.error(
    `Compte créé mais rôle non attribué (HTTP ${role.status}). Relancez après vérification.`,
  );
  process.exit(1);
}
console.log(`Super Admin créé : ${email.toLowerCase()}`);
console.log(
  "Étapes suivantes : « Mot de passe oublié » sur la page de connexion, puis saisir le code reçu par e-mail à chaque connexion.",
);

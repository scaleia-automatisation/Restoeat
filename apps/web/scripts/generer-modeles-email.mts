/**
 * Génère les modèles d'e-mails de Supabase Auth (supabase/templates/*.html) avec le même gabarit
 * que les e-mails envoyés par l'application (src/lib/email-gabarit.ts).
 *
 *   node --experimental-strip-types apps/web/scripts/generer-modeles-email.mts
 *
 * Contact du pied de page : EMAIL_CONTACT et EMAIL_TELEPHONE si présentes, sinon
 * bonjour@eatresto.com sans téléphone. Les modèles sont ensuite repris dans Supabase en ligne
 * (Authentication > Emails), avec les sujets de supabase/config.jsonc.
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { rendreEmail, type ContenuEmail } from "../src/lib/email-gabarit.ts";

const racine = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const SITE = "{{ .SiteURL }}";
const lien = (type: string, suivant: string) =>
  `${SITE}/auth/confirmation?token_hash={{ .TokenHash }}&type=${type}&suivant=${suivant}`;

const contact = {
  email: process.env.EMAIL_CONTACT?.trim() || "bonjour@eatresto.com",
  telephone: process.env.EMAIL_TELEPHONE?.trim() || null,
};

const modeles: Record<string, ContenuEmail> = {
  "confirmation.html": {
    titre: "Bienvenue sur eatresto.com",
    avant: [
      "Bonjour,",
      "Pour activer votre compte sur eatresto.com, confirmez votre adresse e-mail :",
    ],
    bouton: { libelle: "Confirmer mon adresse e-mail", href: lien("email", "/compte") },
    apres: ["Si vous n'avez pas créé de compte, ignorez simplement cet e-mail."],
  },
  "reinitialisation.html": {
    titre: "Réinitialisation de votre mot de passe",
    avant: [
      "Bonjour,",
      "Vous avez demandé à changer votre mot de passe sur eatresto.com. Ce lien est valable une heure :",
    ],
    bouton: {
      libelle: "Choisir un nouveau mot de passe",
      href: lien("recovery", "/nouveau-mot-de-passe"),
    },
    apres: [
      "Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail : votre mot de passe ne change pas.",
    ],
  },
  "invitation.html": {
    titre: "Vous êtes invité sur eatresto.com",
    avant: [
      "Bonjour,",
      "Un restaurant vous invite à rejoindre son équipe sur eatresto.com.",
      "Choisissez votre mot de passe pour activer votre compte, puis acceptez l'invitation :",
    ],
    bouton: {
      libelle: "Activer mon compte",
      href: lien("invite", "/nouveau-mot-de-passe%3Fsuivant%3D/app"),
    },
    apres: ["Si vous ne connaissez pas ce restaurant, ignorez simplement cet e-mail."],
  },
};

for (const [fichier, contenu] of Object.entries(modeles)) {
  const { html } = rendreEmail(contenu, { siteUrl: SITE, contact });
  writeFileSync(join(racine, "supabase/templates", fichier), html);
  console.log(`supabase/templates/${fichier}`);
}

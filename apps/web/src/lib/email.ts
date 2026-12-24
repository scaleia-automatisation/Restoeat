import "server-only";
import { adresseEmail, type BoiteEmail } from "@restoeat/shared";
import { adresseExpediteur, verifierExpediteur } from "@/lib/email-expediteur";
import { MARQUE, rendreEmail, type ContactEmail, type ContenuEmail } from "@/lib/email-gabarit";
import { lireEnvPublic } from "@/lib/env";
import { creerClientAdmin } from "@/lib/supabase/admin";

/** Adresse d'une boîte Eatresto (ex. « commande@eatresto.com »). */
export function adresseEatresto(boite: BoiteEmail): string {
  return adresseEmail(boite);
}

/** Contact affiché dans le pied de page si le Super Admin n'en a pas saisi (Paramètres). */
const CONTACT_PAR_DEFAUT: ContactEmail = { email: "bonjour@eatresto.com", telephone: null };

/**
 * Contact du pied de page : celui que le Super Admin saisit dans Paramètres de la plateforme
 * (« E-mail du support », « Téléphone du support »), sinon EMAIL_CONTACT / EMAIL_TELEPHONE,
 * sinon bonjour@eatresto.com. Une lecture impossible n'empêche jamais l'envoi.
 */
async function contactPlateforme(): Promise<ContactEmail> {
  const repli: ContactEmail = {
    email: process.env.EMAIL_CONTACT?.trim() || CONTACT_PAR_DEFAUT.email,
    telephone: process.env.EMAIL_TELEPHONE?.trim() || CONTACT_PAR_DEFAUT.telephone,
  };
  try {
    const { data } = await creerClientAdmin()
      .from("parametres_plateforme")
      .select("valeur")
      .eq("cle", "contact_support")
      .maybeSingle();
    const valeur = (data?.valeur ?? {}) as { email?: unknown; telephone?: unknown };
    const texte = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
    return {
      email: texte(valeur.email) ?? repli.email,
      telephone: texte(valeur.telephone) ?? repli.telephone,
    };
  } catch {
    return repli;
  }
}

/** Sujet, version HTML (gabarit Eatresto) et version texte d'un e-mail. */
async function preparer(message: { sujet: string; contenu: ContenuEmail }) {
  const { NEXT_PUBLIC_APP_URL } = lireEnvPublic();
  const rendu = rendreEmail(message.contenu, {
    siteUrl: NEXT_PUBLIC_APP_URL,
    contact: await contactPlateforme(),
  });
  return { sujet: message.sujet, ...rendu };
}

/** Vrai si l'application tourne sur la base Supabase locale (développement et tests). */
function baseLocale(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url);
}

/**
 * Seul chemin d'envoi des e-mails de l'application (codes, liens, rapports) : Resend, dans la
 * requête (pas de file d'attente), clé RESEND_API_KEY, expéditeur EMAIL_FROM en @eatresto.com.
 * Sur la base locale sans Resend, l'e-mail est déposé dans Mailpit (MAILPIT_URL) pour les tests.
 * Sans configuration, l'envoi est refusé avec un message clair : rien n'est simulé.
 */
export async function envoyerEmail(message: {
  a: string;
  sujet: string;
  contenu: ContenuEmail;
  /** Adresse qui reçoit les réponses ; sans elle, les réponses vont à l'expéditeur. */
  repondreA?: string;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const cle = process.env.RESEND_API_KEY;
  const expediteur = process.env.EMAIL_FROM;
  const mailpit = process.env.MAILPIT_URL;
  if ((!cle || !expediteur) && mailpit && baseLocale()) {
    return envoyerVersMailpit(mailpit, {
      a: message.a,
      repondreA: message.repondreA,
      ...(await preparer(message)),
    });
  }
  if (!cle || !expediteur) {
    return { ok: false, message: "L'envoi d'e-mails n'est pas encore configuré (Resend)." };
  }
  // Règle verrouillée : jamais d'autre expéditeur que le domaine vérifié (eatresto.com).
  const expediteurInvalide = verifierExpediteur(expediteur);
  if (expediteurInvalide) {
    console.error("Expéditeur des e-mails refusé", { raison: expediteurInvalide });
    return {
      ok: false,
      message: "L'envoi d'e-mails est mal configuré (expéditeur). Prévenez le support Eatresto.",
    };
  }
  const email = await preparer(message);
  try {
    const reponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        // Nom affiché toujours « Eatresto », quel que soit celui écrit dans EMAIL_FROM.
        from: `${MARQUE} <${adresseExpediteur(expediteur)}>`,
        to: [message.a],
        subject: email.sujet,
        html: email.html,
        text: email.texte,
        ...(message.repondreA ? { reply_to: [message.repondreA] } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!reponse.ok) {
      // Raison donnée par Resend (expéditeur non vérifié, clé refusée, quota…) : journalisée
      // pour le diagnostic, jamais montrée telle quelle à l'utilisateur.
      const detail = (await reponse.json().catch(() => null)) as {
        name?: string;
        message?: string;
      } | null;
      console.error("Envoi Resend refusé", {
        statut: reponse.status,
        nom: detail?.name,
        message: detail?.message,
      });
      return { ok: false, message: MESSAGE_ECHEC };
    }
    return { ok: true };
  } catch (erreur) {
    console.error("Envoi Resend impossible", {
      erreur: erreur instanceof Error ? erreur.name : "inconnue",
    });
    return { ok: false, message: MESSAGE_ECHEC };
  }
}

const MESSAGE_ECHEC =
  "L'e-mail n'a pas pu être envoyé. Réessayez dans un instant ; si cela continue, prévenez le support Eatresto.";

async function envoyerVersMailpit(
  base: string,
  message: { a: string; repondreA?: string; sujet: string; html: string; texte: string },
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const reponse = await fetch(`${base.replace(/\/$/, "")}/api/v1/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        From: { Email: "bonjour@eatresto.local", Name: MARQUE },
        To: [{ Email: message.a }],
        ...(message.repondreA ? { ReplyTo: [{ Email: message.repondreA }] } : {}),
        Subject: message.sujet,
        HTML: message.html,
        Text: message.texte,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!reponse.ok) return { ok: false, message: "L'e-mail n'a pas pu être envoyé. Réessayez." };
    return { ok: true };
  } catch {
    return { ok: false, message: "L'e-mail n'a pas pu être envoyé. Réessayez." };
  }
}

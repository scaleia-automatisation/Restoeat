import "server-only";
import { adresseEmail, normaliserDomaineEmail, type BoiteEmail } from "@restoeat/shared";

/** Domaine des adresses Restoeat : EMAIL_DOMAINE s'il est défini, sinon le domaine par défaut. */
export function domaineEmail(): string {
  return normaliserDomaineEmail(process.env.EMAIL_DOMAINE);
}

/** Adresse d'une boîte Restoeat sur le domaine configuré (ex. « commande@… »). */
export function adresseRestoeat(boite: BoiteEmail): string {
  return adresseEmail(boite, domaineEmail());
}

/** « Restoeat <bonjour@…> » : nom affiché (EMAIL_FROM_NAME) et boîte d'envoi. */
export function expediteur(boite: BoiteEmail = "bonjour"): string {
  const nom = (process.env.EMAIL_FROM_NAME ?? "").replace(/[<>"\r\n]/g, "").trim() || "Restoeat";
  return `${nom} <${adresseRestoeat(boite)}>`;
}

/**
 * Envoi d'un e-mail transactionnel par Resend (clé RESEND_API_KEY).
 * L'expéditeur est EMAIL_FROM s'il est défini, sinon la boîte demandée sur le domaine
 * Restoeat (bonjour@ par défaut). Les réponses vont à `repondreA` s'il est indiqué.
 * Sans clé, l'envoi est refusé avec un message clair : rien n'est simulé.
 */
export async function envoyerEmail(message: {
  a: string;
  sujet: string;
  texte: string;
  de?: BoiteEmail;
  repondreA?: string;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const cle = process.env.RESEND_API_KEY;
  if (!cle) {
    return { ok: false, message: "L'envoi d'e-mails n'est pas encore configuré (Resend)." };
  }
  const de = message.de ? expediteur(message.de) : process.env.EMAIL_FROM || expediteur();
  try {
    const reponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: de,
        to: [message.a],
        subject: message.sujet,
        text: message.texte,
        ...(message.repondreA ? { reply_to: [message.repondreA] } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!reponse.ok) return { ok: false, message: "L'e-mail n'a pas pu être envoyé. Réessayez." };
    return { ok: true };
  } catch {
    return { ok: false, message: "L'e-mail n'a pas pu être envoyé. Réessayez." };
  }
}

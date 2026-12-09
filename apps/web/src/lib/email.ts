import "server-only";

/** Vrai si l'application tourne sur la base Supabase locale (développement et tests). */
function baseLocale(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  return /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url);
}

/**
 * Envoi d'un e-mail transactionnel par Resend (clé RESEND_API_KEY, expéditeur EMAIL_FROM).
 * Sur la base locale sans Resend, l'e-mail est déposé dans Mailpit (MAILPIT_URL) pour les tests.
 * Sans configuration, l'envoi est refusé avec un message clair : rien n'est simulé.
 */
export async function envoyerEmail(message: {
  a: string;
  sujet: string;
  texte: string;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const cle = process.env.RESEND_API_KEY;
  const expediteur = process.env.EMAIL_FROM;
  const mailpit = process.env.MAILPIT_URL;
  if ((!cle || !expediteur) && mailpit && baseLocale()) {
    return envoyerVersMailpit(mailpit, message);
  }
  if (!cle || !expediteur) {
    return { ok: false, message: "L'envoi d'e-mails n'est pas encore configuré (Resend)." };
  }
  try {
    const reponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: expediteur,
        to: [message.a],
        subject: message.sujet,
        text: message.texte,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!reponse.ok) return { ok: false, message: "L'e-mail n'a pas pu être envoyé. Réessayez." };
    return { ok: true };
  } catch {
    return { ok: false, message: "L'e-mail n'a pas pu être envoyé. Réessayez." };
  }
}

async function envoyerVersMailpit(
  base: string,
  message: { a: string; sujet: string; texte: string },
): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const reponse = await fetch(`${base.replace(/\/$/, "")}/api/v1/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        From: { Email: "bonjour@restoeat.local", Name: "Eatresto" },
        To: [{ Email: message.a }],
        Subject: message.sujet,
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

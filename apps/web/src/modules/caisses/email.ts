import "server-only";

/**
 * Envoi d'un e-mail transactionnel par Resend (clé RESEND_API_KEY, expéditeur EMAIL_FROM).
 * Sans configuration, l'envoi est refusé avec un message clair : rien n'est simulé.
 */
export async function envoyerEmail(message: {
  a: string;
  sujet: string;
  texte: string;
}): Promise<{ ok: true } | { ok: false; message: string }> {
  const cle = process.env.RESEND_API_KEY;
  const expediteur = process.env.EMAIL_FROM;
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

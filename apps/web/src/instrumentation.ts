import * as Sentry from "@sentry/nextjs";
import { verifierExpediteur } from "@/lib/email-expediteur";
import { COLLECTE_SENTRY } from "@/lib/sentry";

/**
 * Suivi des erreurs (B24). Sentry ne s'active que si SENTRY_DSN est défini ; aucune
 * donnée personnelle n'est envoyée (pas d'IP, pas de cookies, pas de corps de requête).
 */
export async function register() {
  // Au démarrage : un expéditeur hors eatresto.com est signalé tout de suite (les envois
  // seront refusés), au lieu de le découvrir quand un code n'arrive pas.
  if (process.env.RESEND_API_KEY) {
    const raison = verifierExpediteur(process.env.EMAIL_FROM);
    if (raison) console.error(`Configuration e-mail invalide : ${raison}`);
  }
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
    tracesSampleRate: 0.05,
    dataCollection: { ...COLLECTE_SENTRY, httpBodies: [] },
  });
}

export const onRequestError = Sentry.captureRequestError;

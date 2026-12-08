import * as Sentry from "@sentry/nextjs";
import { COLLECTE_SENTRY } from "@/lib/sentry";

/**
 * Suivi des erreurs (B24). Sentry ne s'active que si SENTRY_DSN est défini ; aucune
 * donnée personnelle n'est envoyée (pas d'IP, pas de cookies, pas de corps de requête).
 */
export async function register() {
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

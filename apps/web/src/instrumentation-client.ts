import * as Sentry from "@sentry/nextjs";
import { COLLECTE_SENTRY } from "@/lib/sentry";
import { lireConsentement } from "@/modules/legal/consentement";

// Erreurs du navigateur, seulement si NEXT_PUBLIC_SENTRY_DSN est défini (B24)
// et si la personne l'a accepté (bandeau ou page Cookies, B25).
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn && lireConsentement(document.cookie) === "erreurs") {
  Sentry.init({
    dsn,
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
    tracesSampleRate: 0,
    dataCollection: { ...COLLECTE_SENTRY, httpBodies: [] },
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;

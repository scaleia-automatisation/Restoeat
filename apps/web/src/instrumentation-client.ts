import * as Sentry from "@sentry/nextjs";
import { COLLECTE_SENTRY } from "@/lib/sentry";

// Erreurs du navigateur, seulement si NEXT_PUBLIC_SENTRY_DSN est défini (B24).
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
    tracesSampleRate: 0,
    dataCollection: { ...COLLECTE_SENTRY, httpBodies: [] },
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;

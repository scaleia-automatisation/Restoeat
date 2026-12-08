/**
 * Réglages communs de Sentry (B24) : aucune donnée personnelle ni secret n'est collecté
 * (pas d'utilisateur, d'IP, de cookies, d'en-têtes, de corps, de paramètres d'adresse,
 * ni de valeurs de variables ou de requêtes SQL).
 */
export const COLLECTE_SENTRY = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  databaseQueryData: false,
  stackFrameVariables: false,
} as const;

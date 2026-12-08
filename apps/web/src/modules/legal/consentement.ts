/** Cookie qui mémorise le choix sur les rapports d'erreurs du navigateur (B25). */
export const COOKIE_CONSENTEMENT = "restoeat_consentement";
export type ChoixConsentement = "erreurs" | "refus";

export function lireConsentement(cookies: string): ChoixConsentement | null {
  const valeur = cookies
    .split(";")
    .map((morceau) => morceau.trim())
    .find((morceau) => morceau.startsWith(`${COOKIE_CONSENTEMENT}=`))
    ?.slice(COOKIE_CONSENTEMENT.length + 1);
  return valeur === "erreurs" || valeur === "refus" ? valeur : null;
}

export function ecrireConsentement(choix: ChoixConsentement): string {
  const sixMois = 60 * 60 * 24 * 182;
  return `${COOKIE_CONSENTEMENT}=${choix}; Path=/; Max-Age=${sixMois}; SameSite=Lax`;
}

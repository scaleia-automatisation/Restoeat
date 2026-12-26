/**
 * Langues que la borne sait parler (R17.24), dans l'ordre où elle les propose. Pour en ajouter une :
 * une ligne ici, ses textes dans `textes.ts` et son drapeau dans `drapeau.tsx`.
 */
export const LANGUES = [
  { code: "fr", court: "FR", nom: "Français" },
  { code: "en", court: "EN", nom: "English" },
  { code: "wo", court: "WO", nom: "Wolof" },
] as const;

export type CodeLangue = (typeof LANGUES)[number]["code"];

export const LANGUE_PAR_DEFAUT: CodeLangue = "fr";

/** Avant tout réglage : français et anglais, avec le wolof au Sénégal. */
const langueDuPays = (code: CodeLangue, pays: string) => code !== "wo" || pays === "SN";

/** Langues de la borne d'un restaurant, dans l'ordre d'affichage ; jamais vide. `null` : pas réglées. */
export function languesProposees(codes: readonly string[] | null, pays: string): CodeLangue[] {
  const proposees = LANGUES.map(({ code }) => code).filter((code) =>
    codes ? codes.includes(code) : langueDuPays(code, pays),
  );
  return proposees.length > 0 ? proposees : [LANGUE_PAR_DEFAUT];
}

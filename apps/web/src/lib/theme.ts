export const THEMES = ["clair", "sombre", "systeme"] as const;
export type Theme = (typeof THEMES)[number];
export const COOKIE_THEME = "restoeat-theme";

export function lireTheme(valeur: string | undefined): Theme {
  return THEMES.includes(valeur as Theme) ? (valeur as Theme) : "systeme";
}

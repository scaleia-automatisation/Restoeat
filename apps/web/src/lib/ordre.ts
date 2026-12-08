/** Monte ou descend un élément d'un cran dans une liste ordonnée. */
export function deplacer(ids: string[], id: string, sens: "haut" | "bas"): string[] | null {
  const index = ids.indexOf(id);
  const cible = sens === "haut" ? index - 1 : index + 1;
  if (index < 0 || cible < 0 || cible >= ids.length) return null;
  const resultat = [...ids];
  [resultat[index], resultat[cible]] = [resultat[cible]!, resultat[index]!];
  return resultat;
}

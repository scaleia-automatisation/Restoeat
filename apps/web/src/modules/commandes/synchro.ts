/** Pages de l'espace restaurant qui montrent des commandes ou leurs paiements. */
const RUBRIQUES = ["commandes", "caisse", "tables", "tableau-de-bord"];

export function pageSynchronisee(chemin: string, slug: string): boolean {
  const base = `/app/${slug}/`;
  if (!chemin.startsWith(base)) return false;
  return RUBRIQUES.includes(chemin.slice(base.length).split("/")[0]!);
}

/** Pages de passage : « Retour » ne doit jamais y ramener une personne déjà connectée. */
const PAGES_DE_PASSAGE = [
  "/connexion",
  "/inscription",
  "/mot-de-passe-oublie",
  "/nouveau-mot-de-passe",
  "/auth",
];

/**
 * Nombre de pas à faire dans l'historique (toujours négatif) pour revenir à l'écran précédent,
 * ou null s'il n'y en a pas. Le même écran rechargé avec d'autres filtres n'est pas un écran
 * précédent. `adresses` : historique de l'onglet sur ce site ; `position` : page en cours.
 */
export function pasVersEcranPrecedent(
  adresses: (string | null)[],
  position: number,
): number | null {
  const chemin = (adresse: string | null | undefined) =>
    adresse ? new URL(adresse).pathname : null;
  const actuel = chemin(adresses[position]);
  for (let index = position - 1; index >= 0; index -= 1) {
    const candidat = chemin(adresses[index]);
    if (candidat === null || candidat === actuel) continue;
    if (PAGES_DE_PASSAGE.some((page) => candidat === page || candidat.startsWith(`${page}/`)))
      return null;
    return index - position;
  }
  return null;
}

/**
 * Écran affiché par « Retour » quand il n'y a pas d'écran précédent (page ouverte directement) :
 * la rubrique d'une fiche (/app/x/caisse/ventes → /app/x/caisse), sinon l'accueil de l'espace.
 */
export function ecranParent(chemin: string, base: string, accueil: string): string {
  const segments = chemin.slice(base.length).split("/").filter(Boolean);
  return segments.length > 1 ? `${base}/${segments[0]}` : accueil;
}

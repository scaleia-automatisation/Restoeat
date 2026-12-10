/**
 * Pages Eatresto sur les réseaux sociaux, affichées dans le pied de page.
 *
 * Pour mettre un vrai lien : remplacer "#" par l'adresse de la page, par exemple
 * "https://www.facebook.com/eatresto". Tant qu'une adresse vaut "#", l'icône reste
 * affichée mais le lien ne mène nulle part.
 */
export const RESEAUX_SOCIAUX = {
  facebook: "#",
  instagram: "#",
  tiktok: "#",
  linkedin: "#",
} as const;

export type ReseauSocial = keyof typeof RESEAUX_SOCIAUX;

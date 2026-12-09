import "server-only";
import { urlImage } from "@/modules/catalogue/requetes";

/** URL de l'image de chaque produit qui en a une, par identifiant (vignettes du panier). */
export function imagesProduits(
  produits: { id: string; image: string | null }[],
): Record<string, string> {
  const images: Record<string, string> = {};
  for (const produit of produits) {
    const url = urlImage(produit.image);
    if (url) images[produit.id] = url;
  }
  return images;
}

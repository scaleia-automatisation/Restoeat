import Link from "next/link";
import { ImageOff } from "lucide-react";
import { formaterMontant, type Devise } from "@restoeat/shared";
import { DescriptionCarte } from "@/components/ui";
import { formaterDateHeure } from "@/lib/dates";
import { restaurerProduit } from "@/modules/catalogue/actions";
import { BoutonRestaurerProduit } from "@/modules/catalogue/composants/bouton-restaurer-produit";
import { urlImage, type ProduitArchive } from "@/modules/catalogue/requetes";

/** Produits archivés, le plus récent en premier, chacun avec son bouton « Restaurer ». */
export function ListeArchives({
  slug,
  restaurant,
  produits,
  nomsCategories,
}: {
  slug: string;
  restaurant: { id: string; devise: Devise; fuseauHoraire: string };
  produits: ProduitArchive[];
  nomsCategories: Map<string, string>;
}) {
  if (produits.length === 0) return <DescriptionCarte>Aucun produit archivé.</DescriptionCarte>;
  return (
    <>
      <DescriptionCarte>
        Hors de la carte pour le moment. «&nbsp;Restaurer&nbsp;» remet le produit en vente avec sa
        photo, son prix et ses étapes.
      </DescriptionCarte>
      <ul aria-label="Produits archivés" className="mt-4 flex flex-col gap-2">
        {produits.map((produit) => {
          const image = urlImage(produit.imageChemin);
          const categorie = produit.categorieId ? nomsCategories.get(produit.categorieId) : null;
          return (
            <li
              key={produit.id}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-bordure p-2"
            >
              {image ? (
                // eslint-disable-next-line @next/next/no-img-element -- image publique du stockage Supabase
                <img src={image} alt="" className="size-12 rounded-lg object-cover" />
              ) : (
                <div className="flex size-12 items-center justify-center rounded-lg bg-surface-relief text-texte-doux">
                  <ImageOff className="size-4" aria-hidden />
                </div>
              )}
              <div className="min-w-0 flex-1 basis-40">
                <Link
                  href={`/app/${slug}/catalogue/produits/${produit.id}`}
                  className="break-words font-medium hover:underline"
                >
                  {produit.nom}
                </Link>
                <p className="text-sm text-texte-doux">
                  {categorie ?? "Sans catégorie"} ·{" "}
                  <span className="tabular-nums">
                    {formaterMontant(produit.prix, restaurant.devise)}
                  </span>
                </p>
                <p className="text-sm text-texte-doux">
                  Archivé le {formaterDateHeure(produit.archiveLe, restaurant.fuseauHoraire)}
                </p>
              </div>
              <BoutonRestaurerProduit
                nom={produit.nom}
                restaurer={restaurerProduit.bind(null, restaurant.id, produit.id)}
              />
            </li>
          );
        })}
      </ul>
    </>
  );
}

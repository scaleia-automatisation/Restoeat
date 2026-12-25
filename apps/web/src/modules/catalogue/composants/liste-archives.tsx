import type { ReactNode } from "react";
import Link from "next/link";
import { formaterMontant, type Devise } from "@restoeat/shared";
import { DescriptionCarte } from "@/components/ui";
import { formaterDateHeure } from "@/lib/dates";
import { restaurerProduit, supprimerProduit } from "../actions";
import { restaurerArticle, supprimerArticleArchive } from "../articles";
import { urlImage, type ArticleArchive, type ProduitArchive } from "../requetes";
import { BoutonRestaurer } from "./bouton-restaurer";
import { BoutonSupprimer } from "./bouton-supprimer";
import { VignetteArticle } from "./vignette-article";

function LigneArchive({
  image,
  titre,
  details,
  archiveLe,
  fuseauHoraire,
  children,
}: {
  image: string | null;
  titre: ReactNode;
  details?: ReactNode;
  archiveLe: string;
  fuseauHoraire: string;
  children: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl border border-bordure p-2">
      <VignetteArticle image={image} className="size-12 rounded-lg" />
      <div className="min-w-0 flex-1 basis-40">
        {titre}
        {details ? <p className="text-sm text-texte-doux">{details}</p> : null}
        <p className="text-sm text-texte-doux">
          Archivé le {formaterDateHeure(archiveLe, fuseauHoraire)}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </li>
  );
}

/** Produits archivés, le plus récent en premier, chacun avec « Restaurer » et « Supprimer ». */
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
        photo, son prix et ses étapes. «&nbsp;Supprimer&nbsp;» l&apos;efface pour toujours.
      </DescriptionCarte>
      <ul aria-label="Produits archivés" className="mt-4 flex flex-col gap-2">
        {produits.map((produit) => (
          <LigneArchive
            key={produit.id}
            image={urlImage(produit.imageChemin)}
            archiveLe={produit.archiveLe}
            fuseauHoraire={restaurant.fuseauHoraire}
            titre={
              <Link
                href={`/app/${slug}/catalogue/produits/${produit.id}`}
                className="break-words font-medium hover:underline"
              >
                {produit.nom}
              </Link>
            }
            details={
              <>
                {(produit.categorieId && nomsCategories.get(produit.categorieId)) ??
                  "Sans catégorie"}{" "}
                ·{" "}
                <span className="tabular-nums">
                  {formaterMontant(produit.prix, restaurant.devise)}
                </span>
              </>
            }
          >
            <BoutonRestaurer
              nom={produit.nom}
              restaurer={restaurerProduit.bind(null, restaurant.id, produit.id)}
            />
            <BoutonSupprimer
              element={{ type: "produit", nom: produit.nom }}
              supprimer={supprimerProduit.bind(null, restaurant.id, produit.id, "archives")}
            />
          </LigneArchive>
        ))}
      </ul>
    </>
  );
}

/** Articles archivés, avec les mêmes boutons que les produits. */
export function ListeArticlesArchives({
  restaurant,
  articles,
}: {
  restaurant: { id: string; fuseauHoraire: string };
  articles: ArticleArchive[];
}) {
  if (articles.length === 0) return <DescriptionCarte>Aucun article archivé.</DescriptionCarte>;
  return (
    <>
      <DescriptionCarte>
        Plus proposés dans vos produits. «&nbsp;Restaurer&nbsp;» remet l&apos;article dans ses
        groupes et ses étapes, avec ses prix. «&nbsp;Supprimer&nbsp;» l&apos;efface pour toujours.
      </DescriptionCarte>
      <ul aria-label="Articles archivés" className="mt-4 flex flex-col gap-2">
        {articles.map((article) => (
          <LigneArchive
            key={article.id}
            image={article.image}
            archiveLe={article.archiveLe}
            fuseauHoraire={restaurant.fuseauHoraire}
            titre={<p className="break-words font-medium">{article.nom}</p>}
          >
            <BoutonRestaurer
              nom={`l'article ${article.nom}`}
              restaurer={restaurerArticle.bind(null, restaurant.id, article.id)}
            />
            <BoutonSupprimer
              element={{ type: "article", nom: article.nom }}
              supprimer={supprimerArticleArchive.bind(null, restaurant.id, article.id)}
            />
          </LigneArchive>
        ))}
      </ul>
    </>
  );
}

import type { Metadata } from "next";
import { Alerte, Carte } from "@/components/ui";
import { EnTeteCatalogue } from "@/modules/catalogue/composants/en-tete-catalogue";
import {
  ListeArchives,
  ListeArticlesArchives,
} from "@/modules/catalogue/composants/liste-archives";
import { TitreBloc } from "@/modules/catalogue/composants/titre-bloc";
import {
  articlesArchives,
  categoriesRestaurant,
  produitsArchives,
} from "@/modules/catalogue/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Archivés" };

const RESTAURE: Record<string, string> = {
  "1": "Produit restauré : il est de nouveau en vente.",
  article: "Article restauré : il est de nouveau proposé dans ses groupes et ses étapes.",
};
const SUPPRIME: Record<string, string> = {
  "1": "Produit supprimé définitivement. Les commandes déjà passées ne changent pas.",
  article: "Article supprimé définitivement. Les commandes déjà passées ne changent pas.",
};
const ERREURS: Record<string, string> = {
  "1": "Ce produit n'a pas pu être restauré. Réessayez.",
  article: "Cet article n'a pas pu être restauré. Réessayez.",
  nom: "Un autre article porte déjà ce nom. Renommez-le dans l'onglet « Articles », puis restaurez celui-ci.",
};

/** Produits et articles retirés de la carte, à restaurer (R5.9) ou à supprimer pour toujours (R5.22, R5.23). */
export default async function PageArchives({
  params,
  searchParams,
}: {
  params: Promise<{ restaurant: string }>;
  searchParams: Promise<{ restaure?: string; supprime?: string; erreur?: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "catalogue.modifier");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const [produits, articles, categories, { restaure, supprime, erreur }] = await Promise.all([
    produitsArchives(restaurant.id),
    articlesArchives(restaurant.id),
    categoriesRestaurant(restaurant.id),
    searchParams,
  ]);
  const succes = (restaure && RESTAURE[restaure]) || (supprime && SUPPRIME[supprime]);
  const echec = erreur && ERREURS[erreur];
  return (
    <>
      <EnTeteCatalogue slug={slug} actif="archives" />
      {succes ? <Alerte ton="succes">{succes}</Alerte> : null}
      {echec ? <Alerte ton="danger">{echec}</Alerte> : null}
      <Carte role="region" aria-label="Produits archivés">
        <TitreBloc>Produits archivés</TitreBloc>
        <ListeArchives
          slug={slug}
          restaurant={restaurant}
          produits={produits}
          nomsCategories={new Map(categories.map(({ id, nom }) => [id, nom]))}
        />
      </Carte>
      <Carte role="region" aria-label="Articles archivés">
        <TitreBloc>Articles archivés</TitreBloc>
        <ListeArticlesArchives restaurant={restaurant} articles={articles} />
      </Carte>
    </>
  );
}

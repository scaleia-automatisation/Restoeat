import type { Metadata } from "next";
import { Alerte, Carte } from "@/components/ui";
import { EnTeteCatalogue } from "@/modules/catalogue/composants/en-tete-catalogue";
import { ListeArchives } from "@/modules/catalogue/composants/liste-archives";
import { TitreBloc } from "@/modules/catalogue/composants/titre-bloc";
import { categoriesRestaurant, produitsArchives } from "@/modules/catalogue/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Produits archivés" };

/** Produits retirés de la carte, à restaurer d'un geste (R5.9). */
export default async function PageArchives({
  params,
  searchParams,
}: {
  params: Promise<{ restaurant: string }>;
  searchParams: Promise<{ restaure?: string; erreur?: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "catalogue.modifier");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const [produits, categories, { restaure, erreur }] = await Promise.all([
    produitsArchives(restaurant.id),
    categoriesRestaurant(restaurant.id),
    searchParams,
  ]);
  return (
    <>
      <EnTeteCatalogue slug={slug} actif="archives" />
      {restaure ? (
        <Alerte ton="succes">Produit restauré : il est de nouveau en vente.</Alerte>
      ) : null}
      {erreur ? (
        <Alerte ton="danger">Ce produit n&apos;a pas pu être restauré. Réessayez.</Alerte>
      ) : null}
      <Carte role="region" aria-label="Archivés">
        <TitreBloc>Produits archivés</TitreBloc>
        <ListeArchives
          slug={slug}
          restaurant={restaurant}
          produits={produits}
          nomsCategories={new Map(categories.map(({ id, nom }) => [id, nom]))}
        />
      </Carte>
    </>
  );
}

import { Alerte } from "@/components/ui";
import { fonctionnalitesRestaurant } from "@/modules/abonnements/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";
import { bibliothequeArticles, produitsAvecEtapes } from "../requetes";
import { BibliothequeArticles } from "./bibliotheque-articles";
import { EnTeteCatalogue } from "./en-tete-catalogue";

/** Onglets « Groupes » et « Articles » du catalogue, communs à tous les produits (R5.10). */
export async function PageBibliotheque({
  slug,
  vue,
}: {
  slug: string;
  vue: "articles" | "groupes";
}) {
  const contexte = await exigerContexte(slug, "catalogue.modifier");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const [bibliotheque, produits, fonctionnalites] = await Promise.all([
    bibliothequeArticles(restaurant.id),
    produitsAvecEtapes(restaurant.id),
    fonctionnalitesRestaurant(restaurant.id),
  ]);
  const active = fonctionnalites.some(
    (fonctionnalite) => fonctionnalite.code === "variantes_ingredients" && fonctionnalite.active,
  );
  return (
    <>
      <EnTeteCatalogue slug={slug} actif={vue} />
      {active ? (
        <BibliothequeArticles
          restaurantId={restaurant.id}
          articles={bibliotheque.articles}
          groupes={bibliotheque.groupes}
          catalogue={{ chemin: `/app/${slug}/catalogue`, produits }}
          vue={vue}
        />
      ) : (
        <Alerte ton="info">
          Les articles et les groupes sont disponibles avec la formule Premium.
        </Alerte>
      )}
    </>
  );
}

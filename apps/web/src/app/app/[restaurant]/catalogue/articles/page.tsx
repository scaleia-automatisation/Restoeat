import type { Metadata } from "next";
import Link from "next/link";
import { Alerte } from "@/components/ui";
import { fonctionnalitesRestaurant } from "@/modules/abonnements/requetes";
import { BibliothequeArticles } from "@/modules/catalogue/composants/bibliotheque-articles";
import { bibliothequeArticles, produitsAvecEtapes } from "@/modules/catalogue/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Articles et groupes" };

/** Articles et groupes communs à tous les produits du restaurant (R5.10). */
export default async function PageArticles({
  params,
}: {
  params: Promise<{ restaurant: string }>;
}) {
  const { restaurant: slug } = await params;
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
      <Link
        href={`/app/${slug}/catalogue`}
        className="text-sm font-medium text-marque hover:underline"
      >
        ← Catalogue
      </Link>
      <div>
        <h1 className="text-2xl font-bold">Articles et groupes</h1>
        <p className="mt-1 text-texte-doux">
          Les articles (« Pain noir », « Poulet ») et les groupes (« Base pain burger ») servent à
          composer les étapes de vos produits. Ajoutez-les à une étape, puis réglez les prix sur la
          fiche du produit.
        </p>
      </div>
      {active ? (
        <BibliothequeArticles
          restaurantId={restaurant.id}
          articles={bibliotheque.articles}
          groupes={bibliotheque.groupes}
          catalogue={{ chemin: `/app/${slug}/catalogue`, produits }}
        />
      ) : (
        <Alerte ton="info">
          Les articles et les groupes sont disponibles avec la formule Premium.
        </Alerte>
      )}
    </>
  );
}

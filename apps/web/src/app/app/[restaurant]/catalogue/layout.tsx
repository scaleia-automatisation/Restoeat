import type { ReactNode } from "react";
import { fonctionnalitesRestaurant } from "@/modules/abonnements/requetes";
import { FournisseurPostesArticles } from "@/modules/catalogue/composants/postes-articles";
import { postesDesArticles } from "@/modules/preparation/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

/** Les articles se créent et se modifient dans tout le catalogue : leurs postes y sont connus partout. */
export default async function LayoutCatalogue({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ restaurant: string }>;
}) {
  const contexte = await exigerContexte((await params).restaurant, "catalogue.modifier");
  if (!contexte) return children;
  const [fonctionnalites, postes] = await Promise.all([
    fonctionnalitesRestaurant(contexte.restaurant.id),
    postesDesArticles(contexte.restaurant.id),
  ]);
  const actifs = fonctionnalites.some(
    ({ code, active }) => code === "postes_preparation" && active,
  );
  return (
    <FournisseurPostesArticles valeur={actifs && postes.postes.length > 0 ? postes : null}>
      {children}
    </FournisseurPostesArticles>
  );
}

import { MenuLateral } from "@/components/navigation/menu-lateral";
import { LIBELLES_GROUPES, type EntreeNavigation } from "../navigation";

/** Menu de l'espace restaurant, limité aux entrées autorisées. */
export function NavigationRestaurant({
  slug,
  entrees,
}: {
  slug: string;
  entrees: EntreeNavigation[];
}) {
  const groupes = Object.entries(LIBELLES_GROUPES).map(([groupe, libelle]) => ({
    libelle,
    liens: entrees
      .filter((entree) => entree.groupe === groupe)
      .map((entree) => ({
        href: `/app/${slug}/${entree.segment}`,
        libelle: entree.libelle,
        bientot: entree.blocAVenir !== null,
      })),
  }));
  return <MenuLateral libelle="Menu du restaurant" groupes={groupes} />;
}

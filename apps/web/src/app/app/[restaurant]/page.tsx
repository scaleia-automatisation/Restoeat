import { redirect } from "next/navigation";
import { Alerte } from "@/components/ui";
import { premiereEntree } from "@/modules/restaurants/navigation";
import { exigerContexte } from "@/modules/restaurants/requetes";

/** Entrée dans un restaurant : première page autorisée par les permissions de l'utilisateur. */
export default async function PageEntreeRestaurant({
  params,
}: {
  params: Promise<{ restaurant: string }>;
}) {
  const { restaurant } = await params;
  const contexte = await exigerContexte(restaurant, null);
  if (!contexte) return null;
  const entree = premiereEntree(contexte.permissions);
  if (entree) redirect(`/app/${restaurant}/${entree.segment}`);
  return (
    <Alerte ton="info">
      Aucun module ne vous est encore attribué dans ce restaurant. Demandez à un responsable de vous
      donner les accès nécessaires.
    </Alerte>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { exigerUtilisateur } from "@/lib/auth/utilisateur";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { Ecran } from "@/modules/preparation/composants/ecran";
import { NavigationEcran } from "@/modules/preparation/composants/navigation-ecran";
import { lireFlux } from "@/modules/preparation/flux";
import { mesPermissions, restaurantParId } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Écran" };

/** Un employé ouvre un écran depuis son compte (ECRANS → écran choisi). */
export default async function PageEcran({ params }: { params: Promise<{ ecran: string }> }) {
  const { ecran } = await params;
  await exigerUtilisateur(`/ecran/${ecran}`);
  if (!/^[0-9a-f-]{36}$/.test(ecran)) notFound();
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("flux_ecran", { ecran });
  if (error || !data) notFound();
  const flux = lireFlux(data);
  if (flux.appareil) return <Ecran initial={flux} />;

  const [restaurant, permissions] = await Promise.all([
    restaurantParId(flux.ecran.restaurant_id),
    mesPermissions(flux.ecran.restaurant_id),
  ]);
  const espace = restaurant ? `/app/${restaurant.slug}` : null;
  return (
    <Ecran
      initial={flux}
      navigation={
        <NavigationEcran
          repli={
            espace
              ? `${espace}/${permissions.includes("preparation.valider") ? "cuisine" : "ecrans"}`
              : "/app"
          }
          tableauDeBord={
            espace && permissions.includes("tableau_de_bord.voir")
              ? `${espace}/tableau-de-bord`
              : null
          }
        />
      }
    />
  );
}

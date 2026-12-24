import type { Metadata } from "next";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { validerCommande } from "@/modules/commandes/actions";
import { PriseDeCommande } from "@/modules/commandes/composants/prise-de-commande";
import { carteCaisse } from "@/modules/commandes/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Nouvelle commande" };

export default async function PageNouvelleCommande({
  params,
}: {
  params: Promise<{ restaurant: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "commandes.creer");
  if (!contexte) return null;
  const { restaurant, permissions } = contexte;
  const carte = await carteCaisse(restaurant.id);
  const supabase = await creerClientServeur();
  const { data: ouvert } = carte.modes[0]
    ? await supabase.rpc("restaurant_ouvert", {
        restaurant: restaurant.id,
        mode_service: carte.modes[0],
      })
    : { data: true };

  return (
    <>
      <h1 className="text-2xl font-bold">Nouvelle commande</h1>
      <PriseDeCommande
        slug={slug}
        devise={restaurant.devise}
        categories={carte.categories}
        produits={carte.produits}
        modes={carte.modes}
        tables={carte.tables}
        chevalets={carte.chevalets}
        programmation={carte.programmation}
        fermeMaintenant={ouvert === false}
        peutEncaisser={permissions.includes("encaissements.enregistrer")}
        valider={validerCommande.bind(null, restaurant.id)}
      />
    </>
  );
}

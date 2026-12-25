import type { Metadata } from "next";
import { RafraichirDans } from "@/components/rafraichir-dans";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { moyensActifs } from "@/modules/caisse/requetes";
import { caisseAOuvrir } from "@/modules/caisses/requetes";
import { validerCommande, validerEtEncaisser } from "@/modules/commandes/actions";
import { PriseDeCommande } from "@/modules/commandes/composants/prise-de-commande";
import { carteCaisse } from "@/modules/commandes/requetes";
import { chercherClients } from "@/modules/fidelite/actions";
import { fideliteActive } from "@/modules/fidelite/requetes";
import { verifierCodePromo } from "@/modules/promos/actions";
import { employesRemise } from "@/modules/remises/actions";
import { reglagesRemise } from "@/modules/remises/requetes";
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
  const [carte, moyens, caisseFermee, fidelite, remises] = await Promise.all([
    carteCaisse(restaurant.id),
    moyensActifs(restaurant.id),
    caisseAOuvrir(restaurant.id),
    fideliteActive(restaurant.id),
    reglagesRemise(restaurant.id),
  ]);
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
      <RafraichirDans secondes={carte.changementDans} />
      <PriseDeCommande
        slug={slug}
        devise={restaurant.devise}
        categories={carte.categories}
        produits={carte.produits}
        modes={carte.modes}
        tables={carte.tables}
        chevalets={carte.chevalets}
        quartiers={carte.quartiers}
        programmation={carte.programmation}
        joursMax={carte.joursMax}
        fermeMaintenant={ouvert === false}
        fuseau={restaurant.fuseauHoraire}
        peutEncaisser={permissions.includes("encaissements.enregistrer")}
        moyens={moyens.map((moyen) => ({
          id: moyen.id,
          libelle: moyen.libelle,
          rendu: moyen.rendu_monnaie,
        }))}
        caisseAOuvrir={caisseFermee}
        fidelite={fidelite}
        remises={remises}
        chargerEmployes={employesRemise.bind(null, restaurant.id)}
        chercherClients={chercherClients.bind(null, restaurant.id)}
        valider={validerCommande.bind(null, restaurant.id)}
        verifierPromo={verifierCodePromo.bind(null, restaurant.id)}
        encaisser={validerEtEncaisser.bind(null, restaurant.id)}
      />
    </>
  );
}

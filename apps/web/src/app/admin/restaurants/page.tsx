import type { Metadata } from "next";
import Link from "next/link";
import { paysParCode } from "@restoeat/shared";
import { Cellule, EnTete, Tableau } from "@/components/ui";
import { formaterDateHeure } from "@/lib/dates";
import { BadgeStatut, LIBELLES_STATUTS } from "@/modules/admin/composants/badge-statut";
import { Filtres } from "@/modules/admin/composants/filtres";
import { listeRestaurants, STATUTS_RESTAURANT } from "@/modules/admin/requetes";

export const metadata: Metadata = { title: "Restaurants" };

const OPTIONS_STATUT = [
  { valeur: "", libelle: "Tous" },
  ...STATUTS_RESTAURANT.map((statut) => ({ valeur: statut, libelle: LIBELLES_STATUTS[statut] })),
];

export default async function PageRestaurantsAdmin({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; statut?: string }>;
}) {
  const { q, statut } = await searchParams;
  const restaurants = await listeRestaurants({ recherche: q, statut });
  return (
    <>
      <h1 className="text-2xl font-bold">Restaurants</h1>
      <Filtres
        recherche={q}
        libelleRecherche="Nom, adresse ou ville"
        statut={statut}
        optionsStatut={OPTIONS_STATUT}
      />
      {restaurants.length === 0 ? (
        <p className="text-texte-doux">Aucun restaurant ne correspond.</p>
      ) : (
        <Tableau>
          <thead>
            <tr>
              <EnTete>Restaurant</EnTete>
              <EnTete>Organisation</EnTete>
              <EnTete>Ville</EnTete>
              <EnTete>Statut</EnTete>
              <EnTete>Créé le</EnTete>
            </tr>
          </thead>
          <tbody>
            {restaurants.map((restaurant) => (
              <tr key={restaurant.id}>
                <Cellule>
                  <Link
                    href={`/admin/restaurants/${restaurant.id}`}
                    className="font-medium text-marque hover:underline"
                  >
                    {restaurant.nom}
                  </Link>
                </Cellule>
                <Cellule>{restaurant.organisations?.nom ?? "—"}</Cellule>
                <Cellule>
                  {[restaurant.ville, paysParCode(restaurant.pays)?.nom ?? restaurant.pays]
                    .filter(Boolean)
                    .join(", ")}
                </Cellule>
                <Cellule>
                  <BadgeStatut statut={restaurant.statut} />
                </Cellule>
                <Cellule className="whitespace-nowrap">
                  {formaterDateHeure(restaurant.cree_le)}
                </Cellule>
              </tr>
            ))}
          </tbody>
        </Tableau>
      )}
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Cellule, EnTete, Tableau } from "@/components/ui";
import { formaterDateHeure } from "@/lib/dates";
import { BadgeStatut } from "@/modules/admin/composants/badge-statut";
import { listeOrganisations } from "@/modules/admin/requetes";

export const metadata: Metadata = { title: "Organisations" };

export default async function PageOrganisationsAdmin() {
  const organisations = await listeOrganisations();
  return (
    <>
      <h1 className="text-2xl font-bold">Organisations</h1>
      {organisations.length === 0 ? (
        <p className="text-texte-doux">Aucune organisation pour le moment.</p>
      ) : (
        <Tableau>
          <thead>
            <tr>
              <EnTete>Organisation</EnTete>
              <EnTete>Restaurants</EnTete>
              <EnTete>Créée le</EnTete>
            </tr>
          </thead>
          <tbody>
            {organisations.map((organisation) => (
              <tr key={organisation.id}>
                <Cellule className="font-medium">{organisation.nom}</Cellule>
                <Cellule>
                  <ul className="flex flex-col gap-1">
                    {organisation.restaurants.map((restaurant) => (
                      <li key={restaurant.id} className="flex items-center gap-2">
                        <Link
                          href={`/admin/restaurants/${restaurant.id}`}
                          className="text-marque hover:underline"
                        >
                          {restaurant.nom}
                        </Link>
                        <BadgeStatut statut={restaurant.statut} />
                      </li>
                    ))}
                  </ul>
                </Cellule>
                <Cellule className="whitespace-nowrap">
                  {formaterDateHeure(organisation.cree_le)}
                </Cellule>
              </tr>
            ))}
          </tbody>
        </Tableau>
      )}
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { nomDevise, paysParCode } from "@restoeat/shared";
import { Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Tableau de bord" };

export default async function PageTableauDeBord({
  params,
}: {
  params: Promise<{ restaurant: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "tableau_de_bord.voir");
  if (!contexte) return null;
  const { restaurant, permissions } = contexte;
  const pays = paysParCode(restaurant.pays);

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">Tableau de bord</h1>
        <p className="mt-1 text-texte-doux">{restaurant.nom}</p>
      </div>

      <Carte>
        <TitreCarte>Votre restaurant</TitreCarte>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-texte-doux">Pays</dt>
            <dd className="font-medium">{pays?.nom ?? restaurant.pays}</dd>
          </div>
          <div>
            <dt className="text-texte-doux">Devise</dt>
            <dd className="font-medium first-letter:uppercase">{nomDevise(restaurant.devise)}</dd>
          </div>
          <div>
            <dt className="text-texte-doux">Début de journée</dt>
            <dd className="font-medium">{restaurant.heureDebutJournee}</dd>
          </div>
        </dl>
      </Carte>

      <Carte>
        <TitreCarte>Prochaines étapes</TitreCarte>
        <DescriptionCarte>
          Les chiffres du jour (commandes, encaissements, temps de préparation) apparaîtront ici dès
          les premières commandes.
        </DescriptionCarte>
        {permissions.includes("parametres.modifier") ? (
          <Link
            href={`/app/${restaurant.slug}/parametres`}
            className="mt-4 inline-block text-sm font-medium text-marque hover:underline"
          >
            Compléter les informations du restaurant
          </Link>
        ) : null}
      </Carte>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { ecransRestaurant, LIBELLES_TYPE_ECRAN } from "@/modules/preparation/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Cuisine" };

/** Accès de l'équipe de cuisine aux écrans actifs du restaurant. */
export default async function PageCuisine({ params }: { params: Promise<{ restaurant: string }> }) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "preparation.valider");
  if (!contexte) return null;
  const ecrans = (await ecransRestaurant(contexte.restaurant.id)).filter((ecran) => ecran.actif);

  return (
    <>
      <h1 className="text-2xl font-bold">Cuisine</h1>
      <Carte>
        <TitreCarte>Écrans de préparation</TitreCarte>
        <DescriptionCarte>
          Ouvrez l&apos;écran de votre poste sur cet appareil pour voir et valider les produits à
          préparer.
        </DescriptionCarte>
        {ecrans.length === 0 ? (
          <p className="mt-3 text-sm text-texte-doux">
            Aucun écran actif. Un responsable peut en créer dans « Écrans ».
          </p>
        ) : (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2" aria-label="Écrans actifs">
            {ecrans.map((ecran) => (
              <li key={ecran.id}>
                <Link
                  href={`/ecran/${ecran.id}`}
                  className="flex flex-col rounded-xl border border-bordure p-4 hover:bg-surface-relief"
                >
                  <span className="font-semibold">{ecran.nom}</span>
                  <span className="text-sm text-texte-doux">{LIBELLES_TYPE_ECRAN[ecran.type]}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Carte>
    </>
  );
}

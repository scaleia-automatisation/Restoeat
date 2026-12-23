import type { Metadata } from "next";
import Link from "next/link";
import { Bouton, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { formaterHeure } from "@/lib/dates";
import { fonctionnalitesRestaurant } from "@/modules/abonnements/requetes";
import { categoriesRestaurant } from "@/modules/catalogue/requetes";
import { arreterRush, demarrerRush } from "@/modules/preparation/actions";
import { FormulaireRush } from "@/modules/preparation/composants/formulaire-rush";
import { ecransRestaurant, LIBELLES_TYPE_ECRAN, rushEnCours } from "@/modules/preparation/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "ECRANS" };

/** Accès de l'équipe de cuisine aux écrans actifs du restaurant. */
export default async function PageCuisine({ params }: { params: Promise<{ restaurant: string }> }) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "preparation.valider");
  if (!contexte) return null;
  const { restaurant, permissions } = contexte;
  const [tousLesEcrans, fonctionnalites, rush, categories] = await Promise.all([
    ecransRestaurant(restaurant.id),
    fonctionnalitesRestaurant(restaurant.id),
    rushEnCours(restaurant.id),
    categoriesRestaurant(restaurant.id),
  ]);
  const ecrans = tousLesEcrans.filter((ecran) => ecran.actif);
  const rushPossible =
    (permissions as string[]).includes("preparation.corriger") &&
    (fonctionnalites.find((fonctionnalite) => fonctionnalite.code === "temps_avances")?.active ??
      false);
  const nomsCategories = new Map(categories.map((categorie) => [categorie.id, categorie.nom]));

  return (
    <>
      <h1 className="text-2xl font-bold">ECRANS</h1>
      <Carte>
        <TitreCarte>Écrans de préparation</TitreCarte>
        <DescriptionCarte>
          Ouvrez l&apos;écran de votre poste sur cet appareil pour voir et valider les produits à
          préparer.
        </DescriptionCarte>
        {ecrans.length === 0 ? (
          <p className="mt-3 text-sm text-texte-doux">
            Aucun écran actif. Un responsable peut en créer dans « Réglages des écrans ».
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

      {rushPossible ? (
        <Carte>
          <TitreCarte>Mode rush</TitreCarte>
          <DescriptionCarte>
            Ajoute du temps aux estimations pendant un coup de feu. Les clients voient un temps plus
            juste.
          </DescriptionCarte>
          {rush ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-alerte-doux p-4">
              <p className="font-medium">
                Rush en cours jusqu&apos;à {formaterHeure(rush.fin, restaurant.fuseauHoraire)} :{" "}
                {rush.minutes !== null ? `+${rush.minutes} min` : `+${rush.pourcent} %`}
                {rush.categories
                  ? ` sur ${rush.categories.map((id) => nomsCategories.get(id) ?? "?").join(", ")}`
                  : " sur tout"}
              </p>
              <form action={arreterRush.bind(null, restaurant.id)}>
                <Bouton type="submit" variante="secondaire">
                  Arrêter le rush
                </Bouton>
              </form>
            </div>
          ) : (
            <div className="mt-4">
              <FormulaireRush
                action={demarrerRush.bind(null, restaurant.id)}
                categories={categories.map((categorie) => ({
                  valeur: categorie.id,
                  libelle: categorie.nom,
                }))}
              />
            </div>
          )}
        </Carte>
      ) : null}
    </>
  );
}

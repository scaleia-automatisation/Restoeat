import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Alerte, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { NavigationRestaurant } from "@/modules/restaurants/composants/navigation-restaurant";
import { entreesVisibles } from "@/modules/restaurants/navigation";
import { contexteRestaurant } from "@/modules/restaurants/requetes";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ restaurant: string }>;
}): Promise<Metadata> {
  const resultat = await contexteRestaurant((await params).restaurant);
  return { title: resultat.etat === "ok" ? resultat.contexte.restaurant.nom : "Restaurant" };
}

/**
 * Espace d'un restaurant. L'accès est vérifié à chaque requête par la base (RLS) :
 * un restaurant d'un autre client ou suspendu n'est jamais chargé.
 */
export default async function MiseEnPageRestaurant({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ restaurant: string }>;
}) {
  const resultat = await contexteRestaurant((await params).restaurant);
  if (resultat.etat === "introuvable") notFound();

  if (resultat.etat === "suspendu") {
    return (
      <main className="mx-auto flex max-w-xl flex-col gap-6 px-4 py-12 sm:px-6">
        <Carte role="alertdialog" aria-labelledby="titre-suspension">
          <TitreCarte id="titre-suspension">{resultat.resume.nom} est suspendu</TitreCarte>
          <DescriptionCarte>
            L&apos;accès à cet espace est bloqué. Les commandes en ligne sont fermées.
          </DescriptionCarte>
          {resultat.resume.motifSuspension ? (
            <p className="mt-4 rounded-xl bg-surface-relief p-3 text-sm">
              Motif : {resultat.resume.motifSuspension}
            </p>
          ) : null}
          <p className="mt-4 text-sm text-texte-doux">
            Pour réactiver le restaurant, contactez le support Restoeat.
          </p>
          <Link
            href="/app"
            className="mt-4 inline-block text-sm font-medium text-marque hover:underline"
          >
            Retour à mes restaurants
          </Link>
        </Carte>
      </main>
    );
  }

  const { restaurant, resume, permissions } = resultat.contexte;
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row lg:gap-8">
      <aside className="flex flex-col gap-4 lg:w-60 lg:shrink-0">
        <div className="px-3">
          <p className="truncate font-semibold">{restaurant.nom}</p>
          <p className="text-sm text-texte-doux">{resume.roleNom}</p>
        </div>
        <NavigationRestaurant slug={restaurant.slug} entrees={entreesVisibles(permissions)} />
      </aside>
      <main className="flex min-w-0 flex-1 flex-col gap-6">
        {restaurant.statut === "paiement_en_retard" ? (
          <Alerte ton="alerte">
            Le paiement de l&apos;abonnement est en retard. Régularisez-le pour éviter la suspension
            du restaurant.
          </Alerte>
        ) : null}
        {children}
      </main>
    </div>
  );
}

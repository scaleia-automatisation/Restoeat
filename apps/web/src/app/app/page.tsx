import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, Plus } from "lucide-react";
import { Alerte, Badge, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { formules } from "@/modules/abonnements/requetes";
import { accepterInvitation } from "@/modules/equipe/actions";
import { BoutonAccepterInvitation } from "@/modules/equipe/composants/accepter-invitation";
import { mesInvitations } from "@/modules/equipe/requetes";
import { villesParPays } from "@/modules/lieux/requetes";
import { FormulaireCreationRestaurant } from "@/modules/restaurants/composants/formulaire-creation-restaurant";
import { mesRestaurants, type StatutRestaurant } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Mes restaurants" };

const STATUTS: Record<StatutRestaurant, { libelle: string; ton: "succes" | "alerte" | "danger" }> =
  {
    actif: { libelle: "Actif", ton: "succes" },
    paiement_en_retard: { libelle: "Paiement en retard", ton: "alerte" },
    suspendu: { libelle: "Suspendu", ton: "danger" },
    resilie: { libelle: "Résilié", ton: "danger" },
  };

export default async function PageMesRestaurants({
  searchParams,
}: {
  searchParams: Promise<{ nouveau?: string }>;
}) {
  const [restaurants, invitations, { nouveau }] = await Promise.all([
    mesRestaurants(),
    mesInvitations(),
    searchParams,
  ]);
  const creation = restaurants.length === 0 || nouveau === "1";

  const [catalogue, villes] = creation
    ? await Promise.all([formules(), villesParPays()])
    : [[], {}];

  // Un seul restaurant : on y entre directement (s'il est suspendu, la fenêtre de suspension s'affiche).
  const unique = restaurants.length === 1 ? restaurants[0] : undefined;
  if (!creation && unique && invitations.length === 0) redirect(`/app/${unique.slug}`);

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      {invitations.length > 0 ? (
        <section className="flex flex-col gap-3" aria-labelledby="titre-invitations">
          <h2 id="titre-invitations" className="text-lg font-semibold">
            Invitations reçues
          </h2>
          {invitations.map((invitation) => (
            <Carte
              key={invitation.id}
              className="flex flex-wrap items-center justify-between gap-4"
            >
              <div>
                <TitreCarte>{invitation.restaurantNom}</TitreCarte>
                <DescriptionCarte>Rôle proposé : {invitation.roleNom}</DescriptionCarte>
              </div>
              <BoutonAccepterInvitation action={accepterInvitation.bind(null, invitation.id)} />
            </Carte>
          ))}
          {restaurants.length === 0 ? (
            <p className="text-sm text-texte-doux">
              Vous venez rejoindre une équipe ? Acceptez l&apos;invitation ci-dessus. Pour ouvrir
              votre propre restaurant, remplissez le formulaire ci-dessous.
            </p>
          ) : null}
        </section>
      ) : null}
      {creation ? (
        <>
          <div>
            <h1 className="text-2xl font-bold">
              {restaurants.length === 0 ? "Créez votre restaurant" : "Nouveau restaurant"}
            </h1>
            <p className="mt-1 text-texte-doux">
              Quelques informations suffisent pour commencer. Tout se complète ensuite dans les
              paramètres.
            </p>
          </div>
          <Carte>
            <FormulaireCreationRestaurant formules={catalogue} villes={villes} />
          </Carte>
          {restaurants.length > 0 ? (
            <Link href="/app" className="text-sm font-medium text-marque hover:underline">
              Retour à mes restaurants
            </Link>
          ) : null}
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h1 className="text-2xl font-bold">Mes restaurants</h1>
            <Link
              href="/app?nouveau=1"
              className="inline-flex items-center gap-1 text-sm font-medium text-marque hover:underline"
            >
              <Plus className="size-4" aria-hidden />
              Créer un restaurant
            </Link>
          </div>
          <ul className="flex flex-col gap-3">
            {restaurants.map((restaurant) => {
              const statut = STATUTS[restaurant.statut];
              return (
                <li key={restaurant.id}>
                  <Link href={`/app/${restaurant.slug}`} className="block">
                    <Carte className="flex items-center justify-between gap-4 transition hover:border-marque">
                      <div>
                        <TitreCarte>{restaurant.nom}</TitreCarte>
                        <DescriptionCarte>{restaurant.roleNom}</DescriptionCarte>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge ton={statut.ton}>{statut.libelle}</Badge>
                        <ChevronRight className="size-4 text-texte-doux" aria-hidden />
                      </div>
                    </Carte>
                  </Link>
                </li>
              );
            })}
          </ul>
          {restaurants.some((restaurant) => restaurant.statut === "suspendu") ? (
            <Alerte ton="alerte">
              Un restaurant suspendu reste visible ici, mais son espace est bloqué jusqu&apos;à sa
              réactivation.
            </Alerte>
          ) : null}
        </>
      )}
    </main>
  );
}

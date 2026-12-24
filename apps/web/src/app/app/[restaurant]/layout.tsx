import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BarreNavigation } from "@/components/navigation/boutons-navigation";
import { Alerte, Bouton, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { formaterHeure } from "@/lib/dates";
import { adresseEatresto } from "@/lib/email";
import { fermerAccesSupport } from "@/modules/admin/actions";
import { AlerteNouvellesCommandes } from "@/modules/commandes/composants/alerte-nouvelles-commandes";
import { SynchroCommandes } from "@/modules/commandes/composants/synchro-commandes";
import { seDeconnecter } from "@/modules/auth/actions";
import { parametresPlateforme } from "@/modules/admin/requetes";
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
    const { contact } = await parametresPlateforme();
    // Les restaurants écrivent à restaurants@ si aucun e-mail de support n'est réglé.
    const emailSupport = contact.email ?? adresseEatresto("restaurants");
    return (
      <main className="mx-auto flex max-w-xl flex-col gap-6 px-4 py-12 sm:px-6">
        <Carte role="alertdialog" aria-labelledby="titre-suspension">
          <TitreCarte id="titre-suspension">Service temporairement suspendu</TitreCarte>
          <DescriptionCarte>
            L&apos;accès à l&apos;espace de {resultat.resume.nom} est bloqué. Les commandes en ligne
            sont fermées.
          </DescriptionCarte>
          {resultat.resume.motifSuspension ? (
            <p className="mt-4 rounded-xl bg-surface-relief p-3 text-sm">
              Motif : {resultat.resume.motifSuspension}
            </p>
          ) : null}
          <div className="mt-4 text-sm">
            <p className="text-texte-doux">
              Pour réactiver le restaurant, contactez {contact.nom} :
            </p>
            <ul className="mt-1">
              <li>
                <a href={`mailto:${emailSupport}`} className="text-marque hover:underline">
                  {emailSupport}
                </a>
              </li>
              {contact.telephone ? (
                <li>
                  <a
                    href={`tel:${contact.telephone.replace(/[^+0-9]/g, "")}`}
                    className="text-marque hover:underline"
                  >
                    {contact.telephone}
                  </a>
                </li>
              ) : null}
            </ul>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            {/* R3.4 : « Fermer » ferme la fenêtre et ramène à l'écran de connexion. */}
            <form action={seDeconnecter}>
              <Bouton type="submit">Fermer</Bouton>
            </form>
            <Link href="/app" className="text-sm font-medium text-marque hover:underline">
              Mes autres restaurants
            </Link>
          </div>
        </Carte>
      </main>
    );
  }

  const { restaurant, resume, permissions, support } = resultat.contexte;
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
        <BarreNavigation
          base={`/app/${restaurant.slug}`}
          tableauDeBord={
            permissions.includes("tableau_de_bord.voir")
              ? `/app/${restaurant.slug}/tableau-de-bord`
              : null
          }
        />
        {support ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-alerte bg-alerte-doux px-4 py-3 text-sm text-texte"
          >
            <p>
              <strong>Accès support</strong> en mode{" "}
              {support.mode === "intervention" ? "intervention" : "lecture seule"}, jusqu&apos;à{" "}
              {formaterHeure(support.fin, restaurant.fuseauHoraire)} (heure du restaurant). Motif :{" "}
              {support.motif}. Chaque action est journalisée.
            </p>
            <form
              action={fermerAccesSupport.bind(
                null,
                support.id,
                `/admin/restaurants/${restaurant.id}`,
              )}
            >
              <Bouton type="submit" variante="secondaire" taille="petite">
                Mettre fin à l&apos;accès
              </Bouton>
            </form>
          </div>
        ) : null}
        {restaurant.statut === "paiement_en_retard" ? (
          <Alerte ton="alerte">
            Le paiement de l&apos;abonnement est en retard. Régularisez-le pour éviter la suspension
            du restaurant.
          </Alerte>
        ) : null}
        {permissions.includes("commandes.creer") && !support ? (
          <AlerteNouvellesCommandes restaurantId={restaurant.id} slug={restaurant.slug} />
        ) : null}
        <SynchroCommandes restaurantId={restaurant.id} slug={restaurant.slug} />
        {children}
      </main>
    </div>
  );
}

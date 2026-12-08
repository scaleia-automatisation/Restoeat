import type { Metadata } from "next";
import Link from "next/link";
import { formaterMontant, nomDevise, paysParCode } from "@restoeat/shared";
import { Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { exigerContexte } from "@/modules/restaurants/requetes";
import { abonnementRestaurant } from "@/modules/abonnements/requetes";
import { formaterDateHeure } from "@/lib/dates";
import { LIBELLES_MODES, resumeJournee, type ModeCommande } from "@/modules/commandes/requetes";
import { avancement } from "@/modules/mise-en-service/etapes";
import { etatMiseEnService } from "@/modules/mise-en-service/requetes";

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
  const [abonnement, journee, miseEnService] = await Promise.all([
    permissions.includes("abonnement.gerer") ? abonnementRestaurant(restaurant.id) : null,
    resumeJournee(restaurant.id),
    permissions.includes("parametres.modifier") ? etatMiseEnService(restaurant.id) : null,
  ]);

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">Tableau de bord</h1>
        <p className="mt-1 text-texte-doux">{restaurant.nom}</p>
      </div>

      {miseEnService && !miseEnService.terminee_le ? (
        <Carte>
          <TitreCarte>Mise en service : {avancement(miseEnService)} étapes sur 10</TitreCarte>
          <DescriptionCarte>
            Carte, horaires, paiements, imprimantes, écrans et commande de test : suivez le guide.
          </DescriptionCarte>
          <Link
            href={`/app/${slug}/mise-en-service`}
            className="mt-3 inline-block text-sm font-medium text-marque hover:underline"
          >
            Continuer la mise en service →
          </Link>
        </Carte>
      ) : null}

      {journee ? (
        <Carte>
          <TitreCarte>Aujourd&apos;hui</TitreCarte>
          <dl className="mt-4 grid gap-4 sm:grid-cols-4" aria-label="Résumé de la journée">
            <div>
              <dt className="text-sm text-texte-doux">Commandes</dt>
              <dd className="text-2xl font-bold">{journee.commandes}</dd>
            </div>
            <div>
              <dt className="text-sm text-texte-doux">Chiffre d&apos;affaires</dt>
              <dd className="text-2xl font-bold">
                {formaterMontant(journee.chiffreAffaires, restaurant.devise)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-texte-doux">Panier moyen</dt>
              <dd className="text-2xl font-bold">
                {formaterMontant(journee.panierMoyen, restaurant.devise)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-texte-doux">En cours</dt>
              <dd className="text-2xl font-bold">{journee.enCours}</dd>
            </div>
          </dl>
          {journee.commandes > 0 ? (
            <p className="mt-3 text-sm text-texte-doux">
              {Object.entries(journee.parMode)
                .map(([mode, nombre]) => `${LIBELLES_MODES[mode as ModeCommande]} : ${nombre}`)
                .join(" · ")}
              {journee.annulees > 0 ? ` · ${journee.annulees} annulée(s)` : ""}
            </p>
          ) : null}
          <p className="mt-2 text-xs text-texte-doux">
            Chiffre d&apos;affaires des commandes validées (le détail des encaissements est dans la
            Caisse).
          </p>
        </Carte>
      ) : null}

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

      {abonnement ? (
        <Carte>
          <TitreCarte>Formule {abonnement.formule.nom}</TitreCarte>
          <DescriptionCarte>
            {abonnement.statut === "essai" ? "Essai gratuit jusqu'au " : "Payée jusqu'au "}
            {formaterDateHeure(abonnement.periodeFin, restaurant.fuseauHoraire)}.
          </DescriptionCarte>
          <Link
            href={`/app/${restaurant.slug}/abonnement`}
            className="mt-4 inline-block text-sm font-medium text-marque hover:underline"
          >
            Voir mon abonnement
          </Link>
        </Carte>
      ) : null}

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

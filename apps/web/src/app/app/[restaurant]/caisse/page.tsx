import type { Metadata } from "next";
import Link from "next/link";
import { formaterMontant } from "@restoeat/shared";
import {
  Alerte,
  BadgePremium,
  Bouton,
  Carte,
  Cellule,
  DescriptionCarte,
  EnTete,
  Tableau,
  TitreCarte,
} from "@/components/ui";
import { fonctionnalitesRestaurant } from "@/modules/abonnements/requetes";
import { regrouperCommandes } from "@/modules/caisse/actions";
import { commandesAEncaisser, totauxCaisseJour } from "@/modules/caisse/requetes";
import { SectionMaCaisse } from "@/modules/caisses/composants/section-ma-caisse";
import { LIBELLES_MODES, type ModeCommande } from "@/modules/commandes/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Caisse" };

export default async function PageCaisse({
  params,
  searchParams,
}: {
  params: Promise<{ restaurant: string }>;
  searchParams: Promise<{ erreur?: string }>;
}) {
  const { restaurant: slug } = await params;
  const { erreur } = await searchParams;
  const contexte = await exigerContexte(slug, "encaissements.enregistrer");
  if (!contexte) return null;
  const { restaurant, permissions } = contexte;
  const [aEncaisser, totaux, fonctionnalites] = await Promise.all([
    commandesAEncaisser(restaurant.id),
    totauxCaisseJour(restaurant.id),
    fonctionnalitesRestaurant(restaurant.id),
  ]);
  const regroupement =
    (fonctionnalites.find((fonctionnalite) => fonctionnalite.code === "regroupement_commandes")
      ?.active ??
      false) &&
    permissions.includes("commandes.regrouper");
  const devise = restaurant.devise;
  const totalJour = totaux.reduce((somme, ligne) => somme + ligne.total, 0);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Caisse</h1>
        <nav aria-label="Outils de caisse" className="flex flex-wrap gap-4 text-sm font-medium">
          <Link href={`/app/${slug}/caisse/historique`} className="text-marque hover:underline">
            Historique des opérations
          </Link>
          {permissions.includes("caisse.cloturer") ? (
            <>
              <Link href={`/app/${slug}/caisse/caisses`} className="text-marque hover:underline">
                Caisses et caisse globale
              </Link>
              <Link href={`/app/${slug}/caisse/ventes`} className="text-marque hover:underline">
                Ventes et chiffre d&apos;affaires
              </Link>
              <Link href={`/app/${slug}/caisse/clotures`} className="text-marque hover:underline">
                Clôtures
              </Link>
            </>
          ) : null}
        </nav>
      </div>
      {erreur ? <Alerte ton="danger">{erreur}</Alerte> : null}
      <SectionMaCaisse
        restaurantId={restaurant.id}
        slug={slug}
        devise={devise}
        fuseau={restaurant.fuseauHoraire}
      />
      <Carte>
        <TitreCarte>À encaisser</TitreCarte>
        <DescriptionCarte>Commandes du jour avec un reste à payer.</DescriptionCarte>
        {aEncaisser.length === 0 ? (
          <p className="mt-3 text-texte-doux">Tout est encaissé.</p>
        ) : (
          <form action={regrouperCommandes.bind(null, restaurant.id)} className="mt-4">
            <Tableau aria-label="Commandes à encaisser">
              <thead>
                <tr>
                  {regroupement ? <EnTete>Regrouper</EnTete> : null}
                  <EnTete>N°</EnTete>
                  <EnTete>Mode</EnTete>
                  <EnTete>Client</EnTete>
                  <EnTete>Total</EnTete>
                  <EnTete>Reste à payer</EnTete>
                </tr>
              </thead>
              <tbody>
                {aEncaisser.map((commande) => (
                  <tr key={commande.id}>
                    {regroupement ? (
                      <Cellule>
                        <input
                          type="checkbox"
                          name="commandes"
                          value={commande.id}
                          className="size-5"
                          aria-label={`Regrouper la commande ${commande.numero}`}
                        />
                      </Cellule>
                    ) : null}
                    <Cellule>
                      <Link
                        href={`/app/${slug}/commandes/${commande.id}`}
                        className="font-bold text-marque hover:underline"
                        aria-label={`Encaisser la commande ${commande.numero}`}
                      >
                        {commande.numero}
                      </Link>
                      {commande.jourPasse ? (
                        <span className="block text-xs text-texte-doux">hier</span>
                      ) : null}
                    </Cellule>
                    <Cellule>
                      {LIBELLES_MODES[commande.mode as ModeCommande]}
                      {commande.emplacement ? ` · ${commande.emplacement}` : ""}
                    </Cellule>
                    <Cellule>{commande.prenomClient ?? "—"}</Cellule>
                    <Cellule>{formaterMontant(commande.total, devise)}</Cellule>
                    <Cellule className="font-semibold">
                      {formaterMontant(commande.reste, devise)}
                    </Cellule>
                  </tr>
                ))}
              </tbody>
            </Tableau>
            {regroupement ? (
              <div className="mt-3 flex items-center gap-3">
                <Bouton type="submit" variante="secondaire">
                  Regrouper et payer ensemble
                </Bouton>
                <span className="text-sm text-texte-doux">
                  Les commandes gardent leur numéro ; le paiement est réparti de la plus ancienne à
                  la plus récente.
                </span>
              </div>
            ) : (
              <p className="mt-3 flex items-center gap-2 text-sm text-texte-doux">
                <BadgePremium /> Regrouper plusieurs commandes et les payer ensemble.
              </p>
            )}
          </form>
        )}
      </Carte>
      <Carte>
        <TitreCarte>Encaissements déclarés aujourd&apos;hui</TitreCarte>
        <dl className="mt-3 flex flex-col gap-1 text-sm" aria-label="Totaux par moyen de paiement">
          {totaux.map((ligne) => (
            <div key={ligne.moyen_id} className="flex justify-between">
              <dt>
                {ligne.libelle} <span className="text-texte-doux">({ligne.nombre})</span>
              </dt>
              <dd className="font-medium">{formaterMontant(ligne.total, devise)}</dd>
            </div>
          ))}
          <div className="mt-2 flex justify-between border-t border-bordure pt-2 text-base font-bold">
            <dt>Total</dt>
            <dd>{formaterMontant(totalJour, devise)}</dd>
          </div>
        </dl>
      </Carte>
    </>
  );
}

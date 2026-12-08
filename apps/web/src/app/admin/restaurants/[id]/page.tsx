import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { monnaieDeDevise, nomDevise, paysParCode } from "@restoeat/shared";
import {
  Badge,
  Bouton,
  Carte,
  Cellule,
  DescriptionCarte,
  EnTete,
  Tableau,
  TitreCarte,
} from "@/components/ui";
import { formaterDateHeure } from "@/lib/dates";
import {
  fermerAccesSupport,
  modifierRestaurantAdmin,
  ouvrirAccesSupport,
} from "@/modules/admin/actions";
import { BadgeStatut } from "@/modules/admin/composants/badge-statut";
import { FormulaireAccesSupport } from "@/modules/admin/composants/formulaire-acces-support";
import { accesSupportRestaurant, journalActivite } from "@/modules/admin/requetes";
import { FormulaireInfosRestaurant } from "@/modules/restaurants/composants/formulaire-infos-restaurant";
import { restaurantParId } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Restaurant" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PageRestaurantAdmin({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const restaurant = await restaurantParId(id);
  if (!restaurant) notFound();
  const [acces, journal] = await Promise.all([
    accesSupportRestaurant(id),
    journalActivite({ restaurantId: id, limite: 20 }),
  ]);
  const maintenant = new Date().toISOString();
  const accesEnCours = acces.find((a) => !a.revoque_le && a.fin > maintenant);
  const retour = `/admin/restaurants/${id}`;

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{restaurant.nom}</h1>
        <BadgeStatut statut={restaurant.statut} />
      </div>
      <p className="-mt-4 text-sm text-texte-doux">
        {paysParCode(restaurant.pays)?.nom ?? restaurant.pays} · {nomDevise(restaurant.devise)} ·
        adresse /app/{restaurant.slug}
      </p>

      <Carte>
        <TitreCarte>Accès support</TitreCarte>
        <DescriptionCarte>
          Ouvre l&apos;espace du restaurant pour une durée limitée. Un bandeau signale l&apos;accès
          et chaque action est inscrite au journal.
        </DescriptionCarte>
        <div className="mt-4">
          {accesEnCours ? (
            <div className="flex flex-wrap items-center gap-3">
              <Badge ton="alerte">
                Accès en cours ({accesEnCours.mode}) jusqu&apos;à{" "}
                {formaterDateHeure(accesEnCours.fin)}
              </Badge>
              <Link
                href={`/app/${restaurant.slug}`}
                className="text-sm font-medium text-marque hover:underline"
              >
                Entrer dans le restaurant
              </Link>
              <form action={fermerAccesSupport.bind(null, accesEnCours.id, retour)}>
                <Bouton type="submit" variante="secondaire" taille="petite">
                  Mettre fin à l&apos;accès
                </Bouton>
              </form>
            </div>
          ) : (
            <FormulaireAccesSupport action={ouvrirAccesSupport.bind(null, id)} />
          )}
        </div>
      </Carte>

      <Carte>
        <TitreCarte>Informations du restaurant</TitreCarte>
        <DescriptionCarte>Chaque modification est inscrite au journal.</DescriptionCarte>
        <div className="mt-4">
          <FormulaireInfosRestaurant
            action={modifierRestaurantAdmin.bind(null, id)}
            initial={{
              nom: restaurant.nom,
              raisonSociale: restaurant.raisonSociale ?? "",
              numeroEntreprise: restaurant.numeroEntreprise ?? "",
              numeroTva: restaurant.numeroTva ?? "",
              adresse: restaurant.adresse ?? "",
              codePostal: restaurant.codePostal ?? "",
              ville: restaurant.ville ?? "",
              telephone: restaurant.telephone ?? "",
              emailContact: restaurant.emailContact ?? "",
              monnaie: monnaieDeDevise(restaurant.devise),
              heureDebutJournee: restaurant.heureDebutJournee,
            }}
          />
        </div>
      </Carte>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Derniers accès support</h2>
        {acces.length === 0 ? (
          <p className="text-sm text-texte-doux">Aucun accès support pour ce restaurant.</p>
        ) : (
          <Tableau>
            <thead>
              <tr>
                <EnTete>Début</EnTete>
                <EnTete>Mode</EnTete>
                <EnTete>Motif</EnTete>
                <EnTete>Fin</EnTete>
              </tr>
            </thead>
            <tbody>
              {acces.map((a) => (
                <tr key={a.id}>
                  <Cellule className="whitespace-nowrap">{formaterDateHeure(a.debut)}</Cellule>
                  <Cellule>{a.mode === "lecture" ? "Lecture" : "Intervention"}</Cellule>
                  <Cellule>{a.motif}</Cellule>
                  <Cellule className="whitespace-nowrap">
                    {formaterDateHeure(a.revoque_le && a.revoque_le < a.fin ? a.revoque_le : a.fin)}
                  </Cellule>
                </tr>
              ))}
            </tbody>
          </Tableau>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Journal du restaurant</h2>
        </div>
        {journal.length === 0 ? (
          <p className="text-sm text-texte-doux">Aucune action enregistrée.</p>
        ) : (
          <Tableau>
            <thead>
              <tr>
                <EnTete>Date</EnTete>
                <EnTete>Action</EnTete>
                <EnTete>Auteur</EnTete>
              </tr>
            </thead>
            <tbody>
              {journal.map((entree) => (
                <tr key={entree.id}>
                  <Cellule className="whitespace-nowrap">
                    {formaterDateHeure(entree.cree_le)}
                  </Cellule>
                  <Cellule className="font-mono text-xs">{entree.action}</Cellule>
                  <Cellule>{entree.acteur_type}</Cellule>
                </tr>
              ))}
            </tbody>
          </Tableau>
        )}
      </section>
    </>
  );
}

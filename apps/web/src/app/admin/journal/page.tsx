import type { Metadata } from "next";
import Link from "next/link";
import { Cellule, EnTete, Tableau } from "@/components/ui";
import { formaterDateHeure } from "@/lib/dates";
import { Filtres } from "@/modules/admin/composants/filtres";
import { journalActivite } from "@/modules/admin/requetes";

export const metadata: Metadata = { title: "Journal d'activité" };

const LIBELLES_ACTEURS: Record<string, string> = {
  utilisateur: "Utilisateur",
  super_admin: "Super Admin",
  support: "Support",
  appareil: "Appareil",
  systeme: "Système",
};

export default async function PageJournalAdmin({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; action?: string }>;
}) {
  const { q, action } = await searchParams;
  const filtre = q ?? action;
  const entrees = await journalActivite({ action: filtre });
  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">Journal d&apos;activité</h1>
        <p className="mt-1 text-sm text-texte-doux">
          Actions sensibles de la plateforme, en ajout seul : aucune ligne ne peut être modifiée ni
          supprimée. Les 200 dernières sont affichées.
        </p>
      </div>
      <Filtres recherche={filtre} libelleRecherche="Action (ex. support, restaurant)" />
      {entrees.length === 0 ? (
        <p className="text-texte-doux">Aucune entrée.</p>
      ) : (
        <Tableau>
          <thead>
            <tr>
              <EnTete>Date</EnTete>
              <EnTete>Action</EnTete>
              <EnTete>Auteur</EnTete>
              <EnTete>Restaurant</EnTete>
              <EnTete>Détails</EnTete>
            </tr>
          </thead>
          <tbody>
            {entrees.map((entree) => (
              <tr key={entree.id}>
                <Cellule className="whitespace-nowrap">{formaterDateHeure(entree.cree_le)}</Cellule>
                <Cellule className="font-mono text-xs">{entree.action}</Cellule>
                <Cellule>
                  {LIBELLES_ACTEURS[entree.acteur_type] ?? entree.acteur_type}
                  {entree.acces_support_id ? " (accès support)" : ""}
                </Cellule>
                <Cellule>
                  {entree.restaurant_id ? (
                    <Link
                      href={`/admin/restaurants/${entree.restaurant_id}`}
                      className="text-marque hover:underline"
                    >
                      Voir
                    </Link>
                  ) : (
                    "—"
                  )}
                </Cellule>
                <Cellule className="max-w-xs truncate font-mono text-xs">
                  {Object.keys(entree.details ?? {}).length ? JSON.stringify(entree.details) : "—"}
                </Cellule>
              </tr>
            ))}
          </tbody>
        </Tableau>
      )}
    </>
  );
}

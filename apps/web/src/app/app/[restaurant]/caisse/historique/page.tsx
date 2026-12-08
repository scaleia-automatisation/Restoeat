import type { Metadata } from "next";
import Link from "next/link";
import { formaterMontant } from "@restoeat/shared";
import { BadgePremium, Carte, Cellule, EnTete, Tableau } from "@/components/ui";
import { bornesJournee, decalerJour, formaterHeure } from "@/lib/dates";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { fonctionnalitesRestaurant } from "@/modules/abonnements/requetes";
import { operationsCaisse } from "@/modules/caisse/requetes";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Historique des opérations" };

const LIBELLES = {
  encaissement: "Encaissement",
  annulation: "Annulation",
  remboursement: "Remboursement",
  ticket: "Ticket",
} as const;

/** Sans l'historique avancé (Premium), on remonte 7 jours. */
const JOURS_ESSENTIELLE = 7;

export default async function PageHistorique({
  params,
  searchParams,
}: {
  params: Promise<{ restaurant: string }>;
  searchParams: Promise<{ jour?: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "encaissements.enregistrer");
  if (!contexte) return null;
  const { restaurant } = contexte;
  const supabase = await creerClientServeur();
  const [{ jour: demande }, { data: aujourdhui }, fonctionnalites] = await Promise.all([
    searchParams,
    supabase.rpc("jour_service", { restaurant: restaurant.id }),
    fonctionnalitesRestaurant(restaurant.id),
  ]);
  const avance =
    fonctionnalites.find((fonctionnalite) => fonctionnalite.code === "historique_avance")?.active ??
    false;
  const minimum = avance ? undefined : decalerJour(aujourdhui as string, -JOURS_ESSENTIELLE);
  let jour = /^\d{4}-\d{2}-\d{2}$/.test(demande ?? "") ? demande! : (aujourdhui as string);
  if (jour > (aujourdhui as string)) jour = aujourdhui as string;
  if (minimum && jour < minimum) jour = minimum;
  const bornes = bornesJournee(jour, restaurant.heureDebutJournee, restaurant.fuseauHoraire);
  const operations = bornes ? await operationsCaisse(restaurant.id, bornes.debut, bornes.fin) : [];

  return (
    <>
      <Link
        href={`/app/${slug}/caisse`}
        className="text-sm font-medium text-marque hover:underline"
      >
        ← Caisse
      </Link>
      <h1 className="text-2xl font-bold">Historique des opérations</h1>
      <form method="get" className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Journée de service
          <input
            type="date"
            name="jour"
            defaultValue={jour}
            min={minimum}
            max={aujourdhui as string}
            className="h-11 rounded-xl border border-bordure bg-surface px-3"
          />
        </label>
        <button
          type="submit"
          className="h-11 rounded-xl border border-bordure px-4 font-semibold hover:bg-surface-relief"
        >
          Afficher
        </button>
        {avance ? null : (
          <span className="flex items-center gap-2 text-sm text-texte-doux">
            <BadgePremium /> Historique complet au-delà de {JOURS_ESSENTIELLE} jours.
          </span>
        )}
      </form>
      {operations.length === 0 ? (
        <Carte>
          <p className="text-texte-doux">Aucune opération ce jour-là.</p>
        </Carte>
      ) : (
        <Tableau aria-label="Opérations de caisse">
          <thead>
            <tr>
              <EnTete>Heure</EnTete>
              <EnTete>Opération</EnTete>
              <EnTete>Détail</EnTete>
              <EnTete>Commande</EnTete>
              <EnTete>Montant</EnTete>
              <EnTete>Par</EnTete>
            </tr>
          </thead>
          <tbody>
            {operations.map((operation, index) => (
              <tr key={index}>
                <Cellule>{formaterHeure(operation.le, restaurant.fuseauHoraire)}</Cellule>
                <Cellule>{LIBELLES[operation.type]}</Cellule>
                <Cellule>
                  {operation.libelle}
                  {operation.motif ? (
                    <span className="block text-xs text-texte-doux">{operation.motif}</span>
                  ) : null}
                </Cellule>
                <Cellule>{operation.commande ?? "—"}</Cellule>
                <Cellule
                  className={
                    operation.montant !== null && operation.montant < 0 ? "text-danger" : ""
                  }
                >
                  {operation.montant === null
                    ? "—"
                    : formaterMontant(operation.montant, restaurant.devise)}
                </Cellule>
                <Cellule>{operation.par ?? "—"}</Cellule>
              </tr>
            ))}
          </tbody>
        </Tableau>
      )}
    </>
  );
}

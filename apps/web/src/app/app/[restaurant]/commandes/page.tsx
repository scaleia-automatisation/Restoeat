import type { Metadata } from "next";
import Link from "next/link";
import { formaterMontant } from "@restoeat/shared";
import { Carte } from "@/components/ui";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { lirePaiements } from "@/modules/caisse/paiements";
import { TableauCommandes } from "@/modules/commandes/composants/tableau-commandes";
import { commandesDuJour } from "@/modules/commandes/requetes";
import { STATUTS_TERMINES, totalCommandes } from "@/modules/commandes/statuts";
import { exigerContexte } from "@/modules/restaurants/requetes";

export const metadata: Metadata = { title: "Commandes" };

export default async function PageCommandes({
  params,
  searchParams,
}: {
  params: Promise<{ restaurant: string }>;
  searchParams: Promise<{ vue?: string }>;
}) {
  const { restaurant: slug } = await params;
  const contexte = await exigerContexte(slug, "commandes.creer");
  if (!contexte) return null;
  const { restaurant, permissions } = contexte;
  const [{ vue }, { commandes }] = await Promise.all([
    searchParams,
    commandesDuJour(restaurant.id),
  ]);
  // La page s'ouvre sur « Toutes » ; seul « En cours » a besoin d'un paramètre.
  const toutes = vue !== "en-cours";
  const affichees = toutes
    ? commandes
    : commandes.filter((commande) => !STATUTS_TERMINES.includes(commande.statut));
  // Même règle que les chiffres de l'historique (R8.12).
  const totalVisible =
    permissions.includes("tableau_de_bord.voir") || permissions.includes("statistiques.voir");
  const paiements = await lirePaiements(await creerClientServeur(), affichees);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Commandes du jour</h1>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/app/${slug}/commandes/historique`}
            className="rounded-xl border border-bordure bg-surface px-4 py-2 font-semibold hover:bg-surface-relief"
          >
            Historique
          </Link>
          <Link
            href={`/app/${slug}/nouvelle-commande`}
            className="rounded-xl bg-marque px-4 py-2 font-semibold text-white"
          >
            Nouvelle commande
          </Link>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex gap-2 text-sm" aria-label="Filtre des commandes">
          <Link
            href={`/app/${slug}/commandes?vue=en-cours`}
            aria-current={toutes ? undefined : "page"}
            className={toutes ? "text-texte-doux hover:underline" : "font-semibold text-marque"}
          >
            En cours ({commandes.filter((c) => !STATUTS_TERMINES.includes(c.statut)).length})
          </Link>
          <span aria-hidden>·</span>
          <Link
            href={`/app/${slug}/commandes`}
            aria-current={toutes ? "page" : undefined}
            className={toutes ? "font-semibold text-marque" : "text-texte-doux hover:underline"}
          >
            Toutes ({commandes.length})
          </Link>
        </nav>
        {totalVisible ? (
          <p className="ml-auto text-right">
            <span className="text-sm text-texte-doux">Montant total </span>
            <strong className="text-xl" data-testid="total-commandes">
              {formaterMontant(totalCommandes(affichees), restaurant.devise)}
            </strong>
          </p>
        ) : null}
      </div>
      {affichees.length === 0 ? (
        <Carte>
          <p className="text-texte-doux">
            {toutes ? "Aucune commande aujourd'hui." : "Aucune commande en cours."}
          </p>
        </Carte>
      ) : (
        <TableauCommandes
          slug={slug}
          commandes={affichees}
          paiements={paiements ?? {}}
          devise={restaurant.devise}
          fuseau={restaurant.fuseauHoraire}
          peutEncaisser={permissions.includes("encaissements.enregistrer")}
        />
      )}
    </>
  );
}

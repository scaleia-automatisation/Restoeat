import type { Metadata } from "next";
import Link from "next/link";
import { formaterMontant } from "@restoeat/shared";
import { Badge, Carte, Cellule, EnTete, Tableau } from "@/components/ui";
import { formaterDateHeure, formaterHeure } from "@/lib/dates";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { ListePaiements } from "@/modules/caisse/composants/liste-paiements";
import { lirePaiements } from "@/modules/caisse/paiements";
import {
  commandesDuJour,
  LIBELLES_MODES,
  LIBELLES_PAIEMENTS,
  LIBELLES_STATUTS,
} from "@/modules/commandes/requetes";
import { STATUTS_TERMINES, TONS_STATUTS } from "@/modules/commandes/statuts";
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
  const { restaurant } = contexte;
  const [{ vue }, { commandes }] = await Promise.all([
    searchParams,
    commandesDuJour(restaurant.id),
  ]);
  const toutes = vue === "toutes";
  const affichees = toutes
    ? commandes
    : commandes.filter((commande) => !STATUTS_TERMINES.includes(commande.statut));
  const fuseau = restaurant.fuseauHoraire;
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
      <nav className="flex gap-2 text-sm" aria-label="Filtre des commandes">
        <Link
          href={`/app/${slug}/commandes`}
          aria-current={toutes ? undefined : "page"}
          className={toutes ? "text-texte-doux hover:underline" : "font-semibold text-marque"}
        >
          En cours ({commandes.filter((c) => !STATUTS_TERMINES.includes(c.statut)).length})
        </Link>
        <span aria-hidden>·</span>
        <Link
          href={`/app/${slug}/commandes?vue=toutes`}
          aria-current={toutes ? "page" : undefined}
          className={toutes ? "font-semibold text-marque" : "text-texte-doux hover:underline"}
        >
          Toutes ({commandes.length})
        </Link>
      </nav>
      {affichees.length === 0 ? (
        <Carte>
          <p className="text-texte-doux">
            {toutes ? "Aucune commande aujourd'hui." : "Aucune commande en cours."}
          </p>
        </Carte>
      ) : (
        <Tableau aria-label="Liste des commandes">
          <thead>
            <tr>
              <EnTete>N°</EnTete>
              <EnTete>Heure</EnTete>
              <EnTete>Mode</EnTete>
              <EnTete>Client</EnTete>
              <EnTete>Total</EnTete>
              <EnTete>Statut</EnTete>
              <EnTete>Paiement</EnTete>
            </tr>
          </thead>
          <tbody>
            {affichees.map((commande) => (
              <tr key={commande.id}>
                <Cellule>
                  <Link
                    href={`/app/${slug}/commandes/${commande.id}`}
                    className="font-bold text-marque hover:underline"
                  >
                    {commande.numero}
                  </Link>
                </Cellule>
                <Cellule>
                  {formaterHeure(commande.creeLe, fuseau)}
                  {commande.programmeePour ? (
                    <span className="block text-xs text-texte-doux">
                      pour {formaterDateHeure(commande.programmeePour, fuseau)}
                    </span>
                  ) : null}
                </Cellule>
                <Cellule>
                  {LIBELLES_MODES[commande.mode]}
                  {commande.emplacement ? (
                    <span className="block text-xs text-texte-doux">{commande.emplacement}</span>
                  ) : null}
                </Cellule>
                <Cellule>{commande.prenomClient ?? "—"}</Cellule>
                <Cellule>{formaterMontant(commande.total, restaurant.devise)}</Cellule>
                <Cellule>
                  <Badge ton={TONS_STATUTS[commande.statut]}>
                    {LIBELLES_STATUTS[commande.statut]}
                  </Badge>
                </Cellule>
                <Cellule>
                  {LIBELLES_PAIEMENTS[commande.statutPaiement]}
                  <ListePaiements
                    paiements={paiements?.[commande.id]}
                    devise={restaurant.devise}
                    fuseau={fuseau}
                    className="text-xs"
                  />
                </Cellule>
              </tr>
            ))}
          </tbody>
        </Tableau>
      )}
    </>
  );
}

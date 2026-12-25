import Link from "next/link";
import { formaterMontant, type Devise } from "@restoeat/shared";
import { Badge, Cellule, EnTete, Tableau } from "@/components/ui";
import { formaterDateHeure, formaterHeure } from "@/lib/dates";
import { ListePaiements } from "@/modules/caisse/composants/liste-paiements";
import type { PaiementCommande } from "@/modules/caisse/paiements";
import {
  LIBELLES_MODES,
  LIBELLES_PAIEMENTS,
  LIBELLES_STATUTS,
  type ResumeCommande,
} from "@/modules/commandes/requetes";
import { resteAEncaisser, TONS_PAIEMENTS, TONS_STATUTS } from "@/modules/commandes/statuts";
import { LigneCliquable } from "./ligne-cliquable";

/** Liste des commandes : chaque ligne ouvre la fiche, « Encaisser » va droit au paiement. */
export function TableauCommandes({
  slug,
  commandes,
  paiements,
  devise,
  fuseau,
  peutEncaisser,
}: {
  slug: string;
  commandes: ResumeCommande[];
  paiements: Record<string, PaiementCommande[]>;
  devise: Devise;
  fuseau: string;
  peutEncaisser: boolean;
}) {
  return (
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
          <EnTete>Action</EnTete>
        </tr>
      </thead>
      <tbody>
        {commandes.map((commande) => {
          const fiche = `/app/${slug}/commandes/${commande.id}`;
          const encaissable = peutEncaisser && resteAEncaisser(commande);
          return (
            <LigneCliquable key={commande.id} href={fiche}>
              <Cellule>
                <Link
                  href={fiche}
                  className="font-bold text-marque hover:underline"
                  aria-label={`Ouvrir la commande ${commande.numero}`}
                >
                  {commande.numero}
                </Link>
              </Cellule>
              <Cellule>
                {commande.jourPasse
                  ? formaterDateHeure(commande.creeLe, fuseau)
                  : formaterHeure(commande.creeLe, fuseau)}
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
              <Cellule>{formaterMontant(commande.total, devise)}</Cellule>
              <Cellule>
                <Badge ton={TONS_STATUTS[commande.statut]}>
                  {LIBELLES_STATUTS[commande.statut]}
                </Badge>
              </Cellule>
              <Cellule>
                <Badge ton={TONS_PAIEMENTS[commande.statutPaiement]}>
                  {LIBELLES_PAIEMENTS[commande.statutPaiement]}
                </Badge>
                <ListePaiements
                  paiements={paiements[commande.id]}
                  devise={devise}
                  fuseau={fuseau}
                  className="mt-1 text-xs"
                />
              </Cellule>
              <Cellule>
                <Link
                  href={encaissable ? `${fiche}#encaissement` : fiche}
                  aria-label={`${encaissable ? "Encaisser" : "Voir"} la commande ${commande.numero}`}
                  className={
                    encaissable
                      ? "inline-flex h-9 items-center rounded-xl bg-marque px-3 font-medium text-sur-marque hover:bg-marque-survol"
                      : "inline-flex h-9 items-center rounded-xl border border-bordure bg-surface px-3 font-medium hover:bg-surface-relief"
                  }
                >
                  {encaissable ? "Encaisser" : "Voir"}
                </Link>
              </Cellule>
            </LigneCliquable>
          );
        })}
      </tbody>
    </Tableau>
  );
}

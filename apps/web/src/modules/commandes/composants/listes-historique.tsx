import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { formaterMontant, type Devise } from "@restoeat/shared";
import { Badge } from "@/components/ui";
import { formaterHeure } from "@/lib/dates";
import { ListePaiements } from "@/modules/caisse/composants/liste-paiements";
import type { PaiementCommande } from "@/modules/caisse/paiements";
import { jourEnLettres, jourProche } from "@/modules/commandes/historique";
import {
  LIBELLES_MODES,
  LIBELLES_PAIEMENTS,
  LIBELLES_STATUTS,
  type ResumeCommande,
} from "@/modules/commandes/requetes";
import type { HistoriquePeriode } from "@/modules/commandes/requetes-historique";
import { TONS_STATUTS } from "@/modules/commandes/statuts";

const LISTE =
  "divide-y divide-bordure overflow-hidden rounded-2xl border border-bordure bg-surface";
const LIGNE = "flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-surface-relief";

export function nombreCommandes(nombre: number): string {
  return `${nombre} commande${nombre > 1 ? "s" : ""}`;
}

export function nombreAnnulees(nombre: number): string {
  return `${nombre} annulée${nombre > 1 ? "s" : ""}`;
}

/** Un jour par ligne ; toucher un jour ouvre ses commandes. */
export function ListeJours({
  base,
  jours,
  devise,
  aujourdhui,
}: {
  base: string;
  jours: HistoriquePeriode["jours"];
  devise: Devise;
  aujourdhui: string;
}) {
  return (
    <ul aria-label="Jours" className={LISTE}>
      {jours.map((ligne) => {
        const proche = jourProche(ligne.jour, aujourdhui);
        return (
          <li key={ligne.jour}>
            <Link href={`${base}?jour=${ligne.jour}`} className={LIGNE}>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold first-letter:uppercase">
                  {proche ?? jourEnLettres(ligne.jour)}
                </span>
                <span className="block text-sm text-texte-doux">
                  {proche ? `${jourEnLettres(ligne.jour)} · ` : ""}
                  {nombreCommandes(ligne.commandes)}
                  {ligne.annulees ? ` · ${nombreAnnulees(ligne.annulees)}` : ""}
                </span>
              </span>
              {ligne.chiffre_affaires === null ? null : (
                <span className="whitespace-nowrap text-lg font-bold">
                  {formaterMontant(ligne.chiffre_affaires, devise)}
                </span>
              )}
              <ChevronRight aria-hidden className="size-5 shrink-0 text-texte-doux" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Les commandes d'un jour ; toucher une commande ouvre sa fiche. */
export function ListeCommandes({
  slug,
  commandes,
  paiements,
  devise,
  fuseau,
}: {
  slug: string;
  commandes: ResumeCommande[];
  paiements: Record<string, PaiementCommande[]>;
  devise: Devise;
  fuseau: string;
}) {
  return (
    <ul aria-label="Commandes" className={LISTE}>
      {commandes.map((commande) => {
        const annulee = commande.statut === "annulee";
        return (
          <li key={commande.id}>
            <Link href={`/app/${slug}/commandes/${commande.id}`} className={LIGNE}>
              <span className="min-w-8 shrink-0 text-lg font-bold text-marque">
                <span className="sr-only">Commande n° </span>
                {commande.numero}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">
                  {formaterHeure(commande.creeLe, fuseau)} · {LIBELLES_MODES[commande.mode]}
                </span>
                {commande.emplacement || commande.prenomClient ? (
                  <span className="block truncate text-sm text-texte-doux">
                    {[commande.emplacement, commande.prenomClient].filter(Boolean).join(" · ")}
                  </span>
                ) : null}
                <span className="mt-1 flex flex-wrap gap-1.5">
                  <Badge ton={TONS_STATUTS[commande.statut]}>
                    {LIBELLES_STATUTS[commande.statut]}
                  </Badge>
                  {annulee ? null : (
                    <Badge ton={commande.statutPaiement === "payee" ? "succes" : "alerte"}>
                      {LIBELLES_PAIEMENTS[commande.statutPaiement]}
                    </Badge>
                  )}
                </span>
                <ListePaiements
                  paiements={paiements[commande.id]}
                  devise={devise}
                  fuseau={fuseau}
                  className="mt-1 text-sm"
                />
              </span>
              <span
                className={`whitespace-nowrap text-lg font-bold ${annulee ? "text-texte-doux line-through" : ""}`}
              >
                {formaterMontant(commande.total, devise)}
              </span>
              <ChevronRight aria-hidden className="size-5 shrink-0 text-texte-doux" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { formaterMontant } from "@restoeat/shared";
import { Badge, Carte, DescriptionCarte } from "@/components/ui";
import { formaterDateHeure } from "@/lib/dates";
import { exigerUtilisateur } from "@/lib/auth/utilisateur";
import {
  LIBELLES_MODES,
  LIBELLES_STATUTS,
  type StatutCommande,
} from "@/modules/commandes/requetes";
import { mesCommandes } from "@/modules/marketplace/requetes";

export const metadata: Metadata = { title: "Mes commandes" };

const TERMINEES: string[] = ["servie", "recuperee", "annulee"];

/** Historique du compte client (B20) : commandes passées connecté, en ligne ou par QR code. */
export default async function PageMesCommandes() {
  await exigerUtilisateur("/compte/commandes");
  const commandes = await mesCommandes();

  return (
    <>
      <div>
        <Link href="/compte" className="text-sm font-medium text-marque hover:underline">
          ← Mon compte
        </Link>
        <h1 className="text-2xl font-bold">Mes commandes</h1>
        <p className="mt-1 text-texte-doux">
          Les commandes passées sur Restoeat en étant connecté, en ligne ou depuis une table.
        </p>
      </div>
      {commandes.length === 0 ? (
        <Carte>
          <DescriptionCarte>Vous n&apos;avez pas encore passé de commande.</DescriptionCarte>
          <Link
            href="/restaurants"
            className="mt-3 inline-block font-medium text-marque hover:underline"
          >
            Trouver un restaurant
          </Link>
        </Carte>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Mes commandes">
          {commandes.map((commande) => (
            <li key={commande.code}>
              <Link
                href={`/suivi/${commande.code}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-bordure bg-surface p-4 hover:border-marque"
              >
                <span className="flex flex-col">
                  <span className="font-semibold">
                    {commande.restaurant} · n° {commande.numero}
                  </span>
                  <span className="text-sm text-texte-doux">
                    {formaterDateHeure(commande.cree_le)} · {LIBELLES_MODES[commande.mode]}
                    {commande.emplacement ? ` · ${commande.emplacement}` : ""}
                  </span>
                </span>
                <span className="flex items-center gap-3">
                  <Badge ton={TERMINEES.includes(commande.statut) ? undefined : "info"}>
                    {LIBELLES_STATUTS[commande.statut as StatutCommande]}
                  </Badge>
                  <span className="font-semibold">
                    {formaterMontant(commande.total, commande.devise)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

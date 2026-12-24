"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Devise } from "@restoeat/shared";
import { cn } from "@/lib/cn";
import { ListePaiements } from "@/modules/caisse/composants/liste-paiements";
import { lirePaiements, type PaiementCommande } from "@/modules/caisse/paiements";
import type { StatutPaiementComptoir } from "./jours-comptoir";

const LIBELLES: Record<StatutPaiementComptoir, string> = {
  non_payee: "Non payé",
  partiellement_payee: "Payé en partie",
  payee: "Payé",
  remboursee: "Remboursé",
};

/**
 * Dans « Voir », en petit en haut à droite : comment la commande a été payée (R9.20). Un appareil appairé ne lit pas
 * la caisse : il ne voit que l'état du paiement, sans montant.
 */
export function PaiementComptoir({
  commandeId,
  restaurantId,
  statut,
  fuseau,
  supabase,
}: {
  commandeId: string;
  restaurantId: string;
  statut: StatutPaiementComptoir;
  fuseau: string;
  supabase: SupabaseClient;
}) {
  const [detail, setDetail] = useState<{ devise: Devise; paiements: PaiementCommande[] } | null>(
    null,
  );
  const [erreur, setErreur] = useState(false);

  useEffect(() => {
    let annule = false;
    void Promise.all([
      supabase.from("restaurants").select("devise").eq("id", restaurantId).maybeSingle(),
      lirePaiements(supabase, [{ id: commandeId, statutPaiement: statut }]),
    ]).then(([restaurant, paiements]) => {
      if (annule) return;
      setErreur(!paiements || Boolean(restaurant.error));
      if (paiements && restaurant.data) {
        setDetail({
          devise: restaurant.data.devise as Devise,
          paiements: paiements[commandeId] ?? [],
        });
      }
    });
    return () => {
      annule = true;
    };
  }, [supabase, restaurantId, commandeId, statut]);

  return (
    <section aria-label="Paiement" className="ml-auto max-w-60 text-right text-xs">
      <h3
        className={cn(
          "text-sm font-semibold",
          statut === "payee" && "text-succes",
          (statut === "non_payee" || statut === "partiellement_payee") && "text-red-600",
        )}
      >
        {LIBELLES[statut]}
      </h3>
      {detail ? (
        <ListePaiements
          paiements={detail.paiements}
          devise={detail.devise}
          fuseau={fuseau}
          className="flex flex-col gap-1"
        />
      ) : null}
      {erreur ? (
        <p className="text-danger">Le détail du paiement n&apos;a pas pu être chargé.</p>
      ) : null}
    </section>
  );
}

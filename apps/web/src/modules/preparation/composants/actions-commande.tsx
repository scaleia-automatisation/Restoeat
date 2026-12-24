"use client";

import { CircleCheck, CircleX } from "lucide-react";
import { Bouton } from "@/components/ui";
import type { StatutPaiementComptoir } from "./jours-comptoir";

/** À droite de chaque commande du comptoir : paiement, « Voir » et « Encaisser » (R11.22). */
export function ActionsCommande({
  numero,
  paiement,
  peutEncaisser,
  onVoir,
  onEncaisser,
}: {
  numero: number;
  /** Inconnu tant que le détail du comptoir n'est pas chargé. */
  paiement: StatutPaiementComptoir | undefined;
  peutEncaisser: boolean;
  onVoir: () => void;
  onEncaisser: () => void;
}) {
  const aPayer = paiement === "non_payee" || paiement === "partiellement_payee";
  return (
    <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
      {paiement === "payee" ? (
        <span className="inline-flex items-center gap-1 text-sm font-semibold text-succes">
          <CircleCheck className="size-6" aria-hidden /> Payé
        </span>
      ) : null}
      {aPayer ? (
        <span className="inline-flex items-center gap-1 text-sm font-semibold text-red-600">
          <CircleX className="size-6" aria-hidden />
          {paiement === "non_payee" ? "Non payé" : "Payé en partie"}
        </span>
      ) : null}
      {paiement === "remboursee" ? (
        <span className="text-sm font-semibold text-texte-doux">Remboursé</span>
      ) : null}
      <Bouton variante="secondaire" aria-label={`Voir la commande ${numero}`} onClick={onVoir}>
        Voir
      </Bouton>
      {aPayer && peutEncaisser ? (
        <Bouton aria-label={`Encaisser la commande ${numero}`} onClick={onEncaisser}>
          Encaisser
        </Bouton>
      ) : null}
    </span>
  );
}

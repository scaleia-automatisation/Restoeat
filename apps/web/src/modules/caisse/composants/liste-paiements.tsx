import { formaterMontant, type Devise } from "@restoeat/shared";
import { formaterHeure } from "@/lib/dates";
import type { PaiementCommande } from "@/modules/caisse/paiements";

const LIBELLES_PART = { acompte: "Acompte", solde: "Solde", remboursement: "Remboursement" };

/** Comment une commande a été payée : moyen, montant, heure, et qui a encaissé (R9.20). */
export function ListePaiements({
  paiements,
  devise,
  fuseau,
  className = "text-sm",
}: {
  paiements: PaiementCommande[] | undefined;
  devise: Devise;
  fuseau: string;
  className?: string;
}) {
  if (!paiements?.length) return null;
  return (
    <ul aria-label="Paiements" className={className}>
      {paiements.map((paiement) => (
        <li key={paiement.id}>
          {paiement.part ? `${LIBELLES_PART[paiement.part]} : ` : ""}
          <span className="font-semibold">
            {paiement.moyen} {formaterMontant(paiement.montant, devise)}
          </span>
          <span className="text-texte-doux">
            {" · "}
            {formaterHeure(paiement.le, fuseau)}
            {paiement.par ? ` · par ${paiement.par}` : ""}
            {paiement.rendu
              ? ` · reçu ${formaterMontant(paiement.recu ?? 0, devise)}, rendu ${formaterMontant(paiement.rendu, devise)}`
              : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

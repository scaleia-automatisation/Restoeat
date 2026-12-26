import Link from "next/link";
import {
  formaterMontant,
  MONTANTS_FIDELITE,
  POINTS_PAR_TRANCHE,
  POINTS_REDUCTION,
  type Devise,
} from "@restoeat/shared";
import { ReductionPoints } from "./reduction-points";

/** Panier en ligne : points du client connecté et réduction, ou comment en gagner. */
export function PointsEnLigne({
  panier,
  devise,
  points,
  connecte,
  montant,
  utilises,
  onChanger,
}: {
  /** Adresse du panier, où revenir après la connexion. */
  panier: string;
  devise: Devise;
  points: number | null;
  connecte: boolean;
  montant: number;
  utilises: boolean;
  onChanger: (utiliser: boolean) => void;
}) {
  const tranche = formaterMontant(MONTANTS_FIDELITE[devise], devise);
  return (
    <section
      aria-label="Points de fidélité"
      className="mt-4 flex flex-col gap-2 rounded-xl border border-bordure bg-surface-relief p-3"
    >
      <p className="flex items-center justify-between gap-2 font-bold">
        <span>Points de fidélité</span>
        {points !== null ? <span data-testid="points-client">{points} points</span> : null}
      </p>
      {points !== null ? (
        <ReductionPoints
          points={points}
          devise={devise}
          montant={montant}
          utilises={utilises}
          onChanger={onChanger}
        />
      ) : (
        <p className="text-sm text-texte-doux">
          {tranche} d&apos;achat = {POINTS_PAR_TRANCHE} points. {POINTS_REDUCTION} points ={" "}
          {tranche} de réduction.{" "}
          {connecte ? (
            "Vos points s'afficheront ici après votre première commande payée. Déjà client au restaurant ? Demandez-lui d'ajouter votre e-mail à votre fiche."
          ) : (
            <>
              <Link
                href={`/connexion?suivant=${encodeURIComponent(panier)}`}
                className="font-medium text-marque hover:underline"
              >
                Connectez-vous
              </Link>{" "}
              pour voir et utiliser vos points.
            </>
          )}
        </p>
      )}
    </section>
  );
}

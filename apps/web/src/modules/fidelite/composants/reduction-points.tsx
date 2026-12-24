import { Check, Gift } from "lucide-react";
import {
  formaterMontant,
  MONTANTS_FIDELITE,
  POINTS_REDUCTION,
  type Devise,
} from "@restoeat/shared";

/** Un seul bouton pour dépenser 100 points, à la caisse comme en ligne. */
export function ReductionPoints({
  points,
  devise,
  montant,
  utilises,
  onChanger,
}: {
  points: number;
  devise: Devise;
  /** Produits, code promo déduit : la réduction ne peut pas le dépasser. */
  montant: number;
  utilises: boolean;
  onChanger: (utiliser: boolean) => void;
}) {
  const valeur = formaterMontant(MONTANTS_FIDELITE[devise], devise);
  if (points < POINTS_REDUCTION) {
    return (
      <p className="text-sm text-texte-doux">
        Encore {POINTS_REDUCTION - points} points pour avoir {valeur} de réduction.
      </p>
    );
  }
  if (montant < MONTANTS_FIDELITE[devise]) {
    return (
      <p className="text-sm text-texte-doux">
        Réduction de {valeur} disponible à partir de {valeur} de commande.
      </p>
    );
  }
  const Icone = utilises ? Check : Gift;
  return (
    <button
      type="button"
      aria-pressed={utilises}
      onClick={() => onChanger(!utilises)}
      className={`flex min-h-12 w-full items-center gap-2 rounded-xl px-4 py-2 text-left font-semibold ${
        utilises ? "bg-succes-doux text-succes" : "border-2 border-marque text-marque"
      }`}
    >
      <Icone className="size-5 shrink-0" aria-hidden />
      <span className="flex-1">
        {utilises
          ? `${POINTS_REDUCTION} points utilisés`
          : `Utiliser ${POINTS_REDUCTION} points : − ${valeur}`}
      </span>
      {utilises ? <span className="text-sm underline">Retirer</span> : null}
    </button>
  );
}

/** Vrai si les 100 points peuvent servir sur cette commande. */
export function pointsUtilisables(points: number | null, montant: number, devise: Devise) {
  return points !== null && points >= POINTS_REDUCTION && montant >= MONTANTS_FIDELITE[devise];
}

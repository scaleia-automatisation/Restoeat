import type { Devise } from "../argent";
import { libelleRemise } from "./promo";

/**
 * Points de fidélité (R16.7) : chaque tranche payée donne 10 points, 100 points donnent une
 * réduction égale à une tranche. Mêmes montants que prive.montant_fidelite en base.
 */
export const MONTANTS_FIDELITE: Record<Devise, number> = {
  EUR: 1000,
  XOF: 6500,
  XAF: 6500,
  MAD: 10000,
};
export const POINTS_PAR_TRANCHE = 10;
export const POINTS_REDUCTION = 100;

/** Points donnés par un achat, une fois payé (produits, remises déduites, sans la livraison). */
export function pointsGagnes(montant: number, devise: Devise): number {
  return Math.floor(Math.max(0, montant) / MONTANTS_FIDELITE[devise]) * POINTS_PAR_TRANCHE;
}

/** Remise d'une commande, détaillée : code promo ou remise à la main, puis points de fidélité. */
export function detailRemise(commande: {
  remise?: number | null;
  /** Remise d'un profil ou remise rapide (R9.21), telle que le client la lit. */
  remiseLibelle?: string | null;
  codePromo?: string | null;
  pourcentage?: number | null;
  remisePoints?: number | null;
  pointsUtilises?: number | null;
}): { libelle: string; montant: number }[] {
  const points = commande.remisePoints ?? 0;
  const autre = (commande.remise ?? 0) - points;
  return [
    {
      libelle: commande.remiseLibelle || libelleRemise(commande.codePromo, commande.pourcentage),
      montant: autre,
    },
    {
      libelle: `${commande.pointsUtilises ?? POINTS_REDUCTION} points de fidélité`,
      montant: points,
    },
  ].filter((ligne) => ligne.montant > 0);
}

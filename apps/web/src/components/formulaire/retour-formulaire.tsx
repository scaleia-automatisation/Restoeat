import { Alerte } from "@/components/ui";
import type { EtatFormulaire } from "@/lib/formulaire";

/** Affiche le message global (succès ou erreur) renvoyé par une action de formulaire. */
export function RetourFormulaire({ etat }: { etat: EtatFormulaire }) {
  if (!etat) return null;
  if (etat.ok && etat.message) return <Alerte ton="succes">{etat.message}</Alerte>;
  if (!etat.ok && etat.erreur) return <Alerte ton="danger">{etat.erreur.message}</Alerte>;
  return null;
}

export function erreurChamp(etat: EtatFormulaire, champ: string): string | undefined {
  return etat && !etat.ok ? etat.erreur?.champs?.[champ] : undefined;
}

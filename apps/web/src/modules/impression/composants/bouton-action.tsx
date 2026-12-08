"use client";

import { useActionState } from "react";
import { Alerte, Bouton } from "@/components/ui";
import type { EtatFormulaire } from "@/lib/formulaire";

/** Bouton qui lance une action serveur et affiche son résultat juste en dessous. */
export function BoutonAction({
  action: actionServeur,
  libelle,
  nom,
}: {
  action: (etat: EtatFormulaire) => Promise<EtatFormulaire>;
  libelle: string;
  /** Nom accessible du bouton, quand le libellé seul est ambigu. */
  nom?: string;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  return (
    <form action={action} className="flex flex-col gap-2">
      <div>
        <Bouton type="submit" variante="secondaire" disabled={enCours} aria-label={nom}>
          {libelle}
        </Bouton>
      </div>
      {etat?.ok && etat.message ? <Alerte ton="succes">{etat.message}</Alerte> : null}
      {etat && !etat.ok && etat.erreur ? <Alerte ton="danger">{etat.erreur.message}</Alerte> : null}
    </form>
  );
}

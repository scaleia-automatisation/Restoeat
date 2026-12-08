"use client";

import { useActionState } from "react";
import { Alerte, Bouton } from "@/components/ui";
import type { EtatFormulaire } from "@/lib/formulaire";

/** Crée un code d'appairage et l'affiche une seule fois. */
export function CodeAppairage({
  action: actionServeur,
  dejaAppaire,
}: {
  action: (etat: EtatFormulaire) => Promise<EtatFormulaire>;
  dejaAppaire: boolean;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  return (
    <form action={action} className="flex flex-col gap-3" aria-label="Appairer un appareil">
      {etat?.ok && etat.message ? (
        <div className="rounded-xl border border-bordure bg-surface-relief p-4 text-center">
          <p className="text-sm text-texte-doux">Code à saisir sur l&apos;appareil :</p>
          <p
            className="mt-1 font-mono text-3xl font-bold tracking-[0.3em]"
            data-testid="code-appairage"
          >
            {etat.message}
          </p>
          <p className="mt-2 text-sm text-texte-doux">
            Sur la tablette ou la télévision, ouvrez l&apos;adresse <strong>/appareil</strong> de
            Restoeat. Ce code est valable 10 minutes et ne sert qu&apos;une fois.
          </p>
        </div>
      ) : null}
      {etat && !etat.ok && etat.erreur ? <Alerte ton="danger">{etat.erreur.message}</Alerte> : null}
      <div>
        <Bouton type="submit" variante="secondaire" disabled={enCours}>
          {dejaAppaire ? "Remplacer l'appareil (nouveau code)" : "Créer un code d'appairage"}
        </Bouton>
      </div>
    </form>
  );
}

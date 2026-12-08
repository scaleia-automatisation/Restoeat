"use client";

import { useActionState } from "react";
import { Alerte, Bouton } from "@/components/ui";
import type { EtatFormulaire } from "@/lib/formulaire";

/** Code d'appairage du Print Bridge, montré une seule fois. */
export function CodePont({
  action: actionServeur,
}: {
  action: (etat: EtatFormulaire) => Promise<EtatFormulaire>;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  return (
    <form action={action} className="flex flex-col gap-3" aria-label="Appairer un Print Bridge">
      {etat?.ok && etat.message ? (
        <div className="rounded-xl border border-bordure bg-surface-relief p-4 text-center">
          <p className="text-sm text-texte-doux">Code à saisir dans le Print Bridge :</p>
          <p className="mt-1 font-mono text-3xl font-bold tracking-[0.3em]" data-testid="code-pont">
            {etat.message}
          </p>
          <p className="mt-2 text-sm text-texte-doux">
            Valable 10 minutes, il ne sert qu&apos;une fois.
          </p>
        </div>
      ) : null}
      {etat && !etat.ok && etat.erreur ? <Alerte ton="danger">{etat.erreur.message}</Alerte> : null}
      <div>
        <Bouton type="submit" variante="secondaire" disabled={enCours}>
          Créer un code pour le Print Bridge
        </Bouton>
      </div>
    </form>
  );
}

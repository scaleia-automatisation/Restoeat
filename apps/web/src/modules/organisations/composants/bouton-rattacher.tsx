"use client";

import { useActionState } from "react";
import { Bouton } from "@/components/ui";
import { RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";

/** Rattache un restaurant au groupe, d'un clic. */
export function BoutonRattacher({
  nom,
  action: actionServeur,
}: {
  nom: string;
  action: () => Promise<EtatFormulaire>;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  return (
    <form action={action} className="flex flex-col gap-2" aria-label={`Rattacher ${nom}`}>
      <RetourFormulaire etat={etat} />
      <Bouton type="submit" variante="secondaire" taille="petite" enCours={enCours}>
        Rattacher {nom}
      </Bouton>
    </form>
  );
}

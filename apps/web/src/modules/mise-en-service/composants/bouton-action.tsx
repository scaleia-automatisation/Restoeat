"use client";

import { useActionState } from "react";
import { Bouton } from "@/components/ui";
import { RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";

/** Bouton d'action avec son message de retour. */
export function BoutonAction({
  libelle,
  action: actionServeur,
  variante = "secondaire",
}: {
  libelle: string;
  action: () => Promise<EtatFormulaire>;
  variante?: "principal" | "secondaire";
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  return (
    <form action={action} className="flex flex-col gap-2" aria-label={libelle}>
      <RetourFormulaire etat={etat} />
      <div>
        <Bouton type="submit" variante={variante} taille="petite" enCours={enCours}>
          {libelle}
        </Bouton>
      </div>
    </form>
  );
}

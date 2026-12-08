"use client";

import { useActionState } from "react";
import { Bouton } from "@/components/ui";
import { RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";

export function BoutonAccepterInvitation({
  action: actionServeur,
  libelle = "Rejoindre l'équipe",
}: {
  action: (etat: EtatFormulaire) => Promise<EtatFormulaire>;
  libelle?: string;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  return (
    <form action={action} className="flex flex-col gap-2">
      <RetourFormulaire etat={etat} />
      <div>
        <Bouton type="submit" enCours={enCours}>
          {libelle}
        </Bouton>
      </div>
    </form>
  );
}

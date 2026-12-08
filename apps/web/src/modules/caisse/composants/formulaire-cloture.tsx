"use client";

import { useActionState } from "react";
import { Bouton, Champ } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";

export function FormulaireCloture({
  action: actionServeur,
  jourPropose,
  maximum,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  jourPropose: string;
  maximum: string;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  return (
    <form
      action={action}
      className="flex flex-col gap-3"
      noValidate
      aria-label="Clôturer une journée"
      key={etat ? JSON.stringify(etat) : "initial"}
    >
      <RetourFormulaire etat={etat} />
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-48">
          <Champ
            libelle="Journée"
            name="jour"
            type="date"
            max={maximum}
            defaultValue={etat && !etat.ok ? etat.valeurs?.jour : jourPropose}
            erreur={erreurChamp(etat, "jour")}
          />
        </div>
        <Bouton type="submit" enCours={enCours}>
          Clôturer la journée
        </Bouton>
      </div>
      <p className="text-xs text-texte-doux">
        Une clôture fige les totaux et ne peut plus être modifiée. Le mois et l&apos;année se
        clôturent automatiquement avec leur dernier jour.
      </p>
    </form>
  );
}

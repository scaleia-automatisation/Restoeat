"use client";

import { useActionState } from "react";
import { Bouton, Champ } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";

export function FormulaireAnnulation({
  action: actionServeur,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  const saisies = etat && !etat.ok ? etat.valeurs : undefined;
  return (
    <form
      action={action}
      className="flex flex-col gap-3"
      noValidate
      aria-label="Annuler la commande"
      key={etat ? JSON.stringify(etat) : "initial"}
    >
      <RetourFormulaire etat={etat} />
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <Champ
            libelle="Motif de l'annulation"
            name="motif"
            defaultValue={saisies?.motif}
            erreur={erreurChamp(etat, "motif")}
            maxLength={200}
          />
        </div>
        <Bouton type="submit" variante="danger" enCours={enCours}>
          Annuler la commande
        </Bouton>
      </div>
    </form>
  );
}

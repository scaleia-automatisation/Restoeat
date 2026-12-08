"use client";

import { useActionState } from "react";
import { Bouton, Champ } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";

export function FormulaireNouvelleCategorie({
  action: actionServeur,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  return (
    <form
      action={action}
      className="flex flex-col gap-3"
      noValidate
      aria-label="Nouvelle catégorie"
      key={etat?.ok ? etat.message : "saisie"}
    >
      <RetourFormulaire etat={etat} />
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-48 flex-1">
          <Champ
            libelle="Nom de la catégorie"
            name="nom"
            defaultValue={etat?.ok ? "" : etat?.valeurs?.nom}
            erreur={erreurChamp(etat, "nom")}
          />
        </div>
        <input type="hidden" name="description" value="" />
        <input type="hidden" name="tempsPreparation" value="" />
        <Bouton type="submit" variante="secondaire" enCours={enCours}>
          Ajouter
        </Bouton>
      </div>
    </form>
  );
}

"use client";

import { useActionState } from "react";
import { Bouton } from "@/components/ui";
import { RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";
import { CaseACocher } from "@/modules/catalogue/composants/case-a-cocher";

export interface GroupeCases {
  name: string;
  titre: string;
  options: { valeur: string; libelle: string }[];
  coches: string[];
}

/** Choix multiples (postes d'un produit, postes et catégories d'un écran). */
export function FormulaireCases({
  action: actionServeur,
  groupes,
  libelleBouton,
  nom,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  groupes: GroupeCases[];
  libelleBouton: string;
  nom: string;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  return (
    <form action={action} className="flex flex-col gap-4" aria-label={nom}>
      <RetourFormulaire etat={etat} />
      {groupes.map((groupe) => (
        <fieldset key={groupe.name} className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">{groupe.titre}</legend>
          {groupe.options.length === 0 ? (
            <p className="text-sm text-texte-doux">Aucun choix disponible.</p>
          ) : (
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              {groupe.options.map((option) => (
                <CaseACocher
                  key={option.valeur}
                  name={groupe.name}
                  value={option.valeur}
                  libelle={option.libelle}
                  defaultChecked={groupe.coches.includes(option.valeur)}
                />
              ))}
            </div>
          )}
        </fieldset>
      ))}
      <div>
        <Bouton type="submit" disabled={enCours}>
          {libelleBouton}
        </Bouton>
      </div>
    </form>
  );
}

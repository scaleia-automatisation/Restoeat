"use client";

import { useState } from "react";
import {
  StatutEnregistrement,
  useEnregistrementAuto,
} from "@/components/formulaire/enregistrement-auto";
import type { EtatFormulaire } from "@/lib/formulaire";
import { CaseACocher } from "@/modules/catalogue/composants/case-a-cocher";

export interface GroupeCases {
  name: string;
  titre: string;
  options: { valeur: string; libelle: string }[];
  coches: string[];
}

/** Choix multiples (postes d'un produit, postes et catégories d'un écran), enregistrés à chaque clic. */
export function FormulaireCases({
  action,
  groupes,
  nom,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  groupes: GroupeCases[];
  nom: string;
}) {
  const { proprietes, ...enregistrement } = useEnregistrementAuto(action);
  const [coches] = useState(() => new Map(groupes.map(({ name, coches }) => [name, coches])));
  return (
    <form {...proprietes} className="flex flex-col gap-4" aria-label={nom}>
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
                  defaultChecked={coches.get(groupe.name)?.includes(option.valeur)}
                />
              ))}
            </div>
          )}
        </fieldset>
      ))}
      <StatutEnregistrement {...enregistrement} />
    </form>
  );
}

"use client";

import { useActionState } from "react";
import { Bouton, Champ, Selection } from "@/components/ui";
import { RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";
import { CaseACocher } from "@/modules/catalogue/composants/case-a-cocher";

const PRESENCES = [
  { valeur: "aucune", libelle: "Invisible sur la marketplace" },
  { valeur: "vitrine", libelle: "Vitrine seule (carte et infos, sans commande)" },
  { valeur: "commande", libelle: "Vitrine et commande en ligne" },
];

/** Réglages de la vitrine : présence, description, cuisines, logo et couverture. */
export function FormulaireVitrine({
  action: actionServeur,
  presence,
  description,
  cuisines,
  logo,
  couverture,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  presence: string;
  description: string;
  cuisines: { id: string; nom: string; choisie: boolean }[];
  logo: string | null;
  couverture: string | null;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  const saisies = etat && !etat.ok ? etat.valeurs : undefined;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate aria-label="Vitrine">
      <Selection
        libelle="Présence sur la marketplace"
        name="presence"
        options={PRESENCES}
        defaultValue={saisies?.presence ?? presence}
      />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="description" className="text-sm font-medium">
          Présentation du restaurant
        </label>
        <textarea
          id="description"
          name="description"
          rows={4}
          maxLength={1000}
          defaultValue={saisies?.description ?? description}
          className="rounded-xl border border-bordure bg-surface px-3.5 py-2 text-base"
        />
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">Cuisines (trois au maximum)</legend>
        <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
          {cuisines.map((cuisine) => (
            <CaseACocher
              key={cuisine.id}
              libelle={cuisine.nom}
              name={`cuisine_${cuisine.id}`}
              defaultChecked={
                saisies && `cuisine_${cuisine.id}` in saisies
                  ? saisies[`cuisine_${cuisine.id}`] === "on"
                  : cuisine.choisie
              }
            />
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ
          libelle={logo ? "Remplacer le logo" : "Logo"}
          name="logo"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aide="Carré, JPEG, PNG ou WebP, 2 Mo au maximum."
          className="h-auto py-2"
        />
        <Champ
          libelle={couverture ? "Remplacer la photo de couverture" : "Photo de couverture"}
          name="couverture"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aide="Format paysage, 2 Mo au maximum."
          className="h-auto py-2"
        />
      </div>
      <RetourFormulaire etat={etat} />
      <div>
        <Bouton type="submit" enCours={enCours}>
          Enregistrer la vitrine
        </Bouton>
      </div>
    </form>
  );
}

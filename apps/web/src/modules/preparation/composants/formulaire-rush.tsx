"use client";

import { useActionState } from "react";
import { Bouton, Champ, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";
import { CaseACocher } from "@/modules/catalogue/composants/case-a-cocher";

/** Lancer le mode rush : durée, majoration, catégories concernées (R14.4). */
export function FormulaireRush({
  action: actionServeur,
  categories,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  categories: { valeur: string; libelle: string }[];
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  const saisies = etat && !etat.ok ? etat.valeurs : undefined;
  return (
    <form
      action={action}
      className="flex flex-col gap-4"
      noValidate
      aria-label="Lancer le mode rush"
      key={etat ? JSON.stringify(etat) : "initial"}
    >
      <RetourFormulaire etat={etat} />
      <div className="flex flex-wrap items-end gap-3">
        <Champ
          libelle="Pendant (minutes)"
          name="duree"
          inputMode="numeric"
          defaultValue={saisies?.duree ?? "60"}
          erreur={erreurChamp(etat, "duree")}
        />
        <Selection
          libelle="Majoration"
          name="type"
          defaultValue={saisies?.type ?? "minutes"}
          options={[
            { valeur: "minutes", libelle: "En minutes" },
            { valeur: "pourcent", libelle: "En pourcentage" },
          ]}
        />
        <Champ
          libelle="Valeur"
          name="valeur"
          inputMode="numeric"
          defaultValue={saisies?.valeur ?? "10"}
          erreur={erreurChamp(etat, "valeur")}
        />
      </div>
      {categories.length > 0 ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold">
            Catégories concernées (aucune cochée : tout le restaurant)
          </legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {categories.map((categorie) => (
              <CaseACocher
                key={categorie.valeur}
                name="categories"
                value={categorie.valeur}
                libelle={categorie.libelle}
              />
            ))}
          </div>
        </fieldset>
      ) : null}
      <div>
        <Bouton type="submit" disabled={enCours}>
          Lancer le mode rush
        </Bouton>
      </div>
    </form>
  );
}

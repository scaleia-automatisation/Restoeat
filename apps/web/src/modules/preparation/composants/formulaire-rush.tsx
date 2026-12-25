"use client";

import { useActionState, useState } from "react";
import { Bouton, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";
import { CaseACocher } from "@/modules/catalogue/composants/case-a-cocher";
import { libelleMinutes, optionsNombre, suite } from "@/lib/options-nombre";

const DUREES = [15, 30, 45, 60, 90, 120, 180, 240];
const MAJORATIONS = {
  minutes: { defaut: "10", options: optionsNombre([...suite(5, 30, 5), 45, 60], libelleMinutes) },
  pourcent: {
    defaut: "20",
    options: optionsNombre([10, 20, 25, 30, 40, 50, 75, 100, 150, 200], (taux) => `${taux} %`),
  },
};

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
  const [type, setType] = useState<keyof typeof MAJORATIONS>("minutes");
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
        <Selection
          libelle="Pendant"
          name="duree"
          options={optionsNombre(DUREES, libelleMinutes)}
          defaultValue={saisies?.duree ?? "60"}
          erreur={erreurChamp(etat, "duree")}
        />
        <Selection
          libelle="Majoration"
          name="type"
          value={type}
          onChange={(evenement) => setType(evenement.target.value as keyof typeof MAJORATIONS)}
          options={[
            { valeur: "minutes", libelle: "En minutes" },
            { valeur: "pourcent", libelle: "En pourcentage" },
          ]}
        />
        <Selection
          // Les choix suivent la majoration : en minutes ou en pourcentage.
          key={type}
          libelle="Valeur"
          name="valeur"
          options={MAJORATIONS[type].options}
          defaultValue={
            saisies?.type === type && saisies.valeur ? saisies.valeur : MAJORATIONS[type].defaut
          }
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

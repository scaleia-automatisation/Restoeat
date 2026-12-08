"use client";

import { useActionState } from "react";
import { JOURS_SEMAINE, MODES_HORAIRE } from "@restoeat/shared";
import { Bouton, Champ, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";

/** Une plage horaire sur plusieurs jours : horaires du restaurant (avec mode) ou plage de vente. */
export function FormulairePlage({
  action: actionServeur,
  avecMode,
  nom,
  libelleBouton,
  champs = ["ouverture", "fermeture"],
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  avecMode: boolean;
  nom: string;
  libelleBouton: string;
  champs?: [string, string];
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  const saisies = etat && !etat.ok ? etat.valeurs : undefined;
  return (
    <form
      action={action}
      className="flex flex-col gap-3"
      noValidate
      aria-label={nom}
      key={etat ? JSON.stringify(etat) : "initial"}
    >
      <RetourFormulaire etat={etat} />
      <fieldset className="flex flex-wrap gap-3">
        <legend className="mb-1 text-sm font-medium">Jours</legend>
        {JOURS_SEMAINE.map((jour) => (
          <label key={jour.valeur} className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" name="jours" value={jour.valeur} className="size-4" />
            {jour.libelle}
          </label>
        ))}
      </fieldset>
      {erreurChamp(etat, "jours") ? (
        <p className="text-sm text-danger">{erreurChamp(etat, "jours")}</p>
      ) : null}
      <div className="flex flex-wrap items-end gap-3">
        {avecMode ? (
          <div className="min-w-44">
            <Selection
              libelle="Service"
              name="mode"
              options={MODES_HORAIRE.map((mode) => ({
                valeur: mode.valeur,
                libelle: mode.libelle,
              }))}
              defaultValue={saisies?.mode ?? "sur_place"}
            />
          </div>
        ) : null}
        <div className="w-32">
          <Champ
            libelle="De"
            name={champs[0]}
            type="time"
            defaultValue={saisies?.[champs[0]] ?? "11:00"}
            erreur={erreurChamp(etat, champs[0])}
          />
        </div>
        <div className="w-32">
          <Champ
            libelle="À"
            name={champs[1]}
            type="time"
            defaultValue={saisies?.[champs[1]] ?? "15:00"}
            erreur={erreurChamp(etat, champs[1])}
          />
        </div>
        <Bouton type="submit" variante="secondaire" enCours={enCours}>
          {libelleBouton}
        </Bouton>
      </div>
    </form>
  );
}

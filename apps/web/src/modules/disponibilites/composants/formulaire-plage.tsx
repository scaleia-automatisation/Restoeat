"use client";

import { useActionState } from "react";
import { JOURS_SEMAINE, MODES_HORAIRE } from "@restoeat/shared";
import { Bouton, ChampHeure, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";

/** Cases des jours de la semaine (champ « jours »). */
export function CasesJours({ coches = [] }: { coches?: number[] }) {
  return (
    <fieldset className="flex flex-wrap gap-3">
      <legend className="mb-1 text-sm font-medium">Jours</legend>
      {JOURS_SEMAINE.map((jour) => (
        <label key={jour.valeur} className="flex items-center gap-1.5 text-sm">
          <input
            type="checkbox"
            name="jours"
            value={jour.valeur}
            defaultChecked={coches.includes(jour.valeur)}
            className="size-4"
          />
          {jour.libelle}
        </label>
      ))}
    </fieldset>
  );
}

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
      <CasesJours />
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
          <ChampHeure
            libelle="De"
            name={champs[0]}
            defaultValue={saisies?.[champs[0]] ?? "11:00"}
            erreur={erreurChamp(etat, champs[0])}
          />
        </div>
        <div className="w-32">
          <ChampHeure
            libelle="À"
            name={champs[1]}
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

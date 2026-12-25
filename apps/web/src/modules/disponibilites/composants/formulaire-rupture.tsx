"use client";

import { useActionState, useState } from "react";
import { DUREES_RUPTURE } from "@restoeat/shared";
import { Bouton, Champ, ChampDateHeure, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";
import { libelleJours, optionsNombre, suite } from "@/lib/options-nombre";

export function FormulaireRupture({
  action: actionServeur,
  groupes,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  groupes: { libelle: string; options: { valeur: string; libelle: string }[] }[];
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  const saisies = etat && !etat.ok ? etat.valeurs : undefined;
  const [duree, setDuree] = useState(saisies?.duree ?? "1h");
  return (
    <form
      action={action}
      className="flex flex-col gap-4"
      noValidate
      aria-label="Mettre en rupture"
      key={etat ? JSON.stringify(etat) : "initial"}
    >
      <RetourFormulaire etat={etat} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="cible-rupture" className="text-sm font-medium">
            Ce qui manque
          </label>
          <select
            id="cible-rupture"
            name="cible"
            defaultValue={saisies?.cible ?? ""}
            className="h-11 rounded-xl border border-bordure bg-surface px-3 text-base"
          >
            <option value="">Choisir…</option>
            {groupes.map((groupe) => (
              <optgroup key={groupe.libelle} label={groupe.libelle}>
                {groupe.options.map((option) => (
                  <option key={option.valeur} value={option.valeur}>
                    {option.libelle}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {erreurChamp(etat, "cible") ? (
            <p className="text-sm text-danger">{erreurChamp(etat, "cible")}</p>
          ) : null}
        </div>
        <Champ
          libelle="Raison"
          name="motif"
          placeholder="Plus de stock"
          defaultValue={saisies?.motif}
          erreur={erreurChamp(etat, "motif")}
        />
        <Selection
          libelle="Durée"
          name="duree"
          options={DUREES_RUPTURE.map((choix) => ({
            valeur: choix.valeur,
            libelle: choix.libelle,
          }))}
          value={duree}
          onChange={(evenement) => setDuree(evenement.target.value)}
          erreur={erreurChamp(etat, "duree")}
        />
        {duree === "jours" ? (
          <Selection
            libelle="Nombre de jours"
            name="nombreJours"
            options={optionsNombre([...suite(2, 7), 10, 14, 21, 30, 60], libelleJours)}
            defaultValue={saisies?.nombreJours ?? "2"}
            erreur={erreurChamp(etat, "nombreJours")}
          />
        ) : null}
        {duree === "personnalisee" ? (
          <ChampDateHeure
            libelle="Jusqu'au"
            name="jusquA"
            valeurInitiale={saisies?.jusquA}
            erreur={erreurChamp(etat, "jusquA")}
          />
        ) : null}
      </div>
      <div>
        <Bouton type="submit" variante="danger" enCours={enCours}>
          Mettre en rupture
        </Bouton>
      </div>
    </form>
  );
}

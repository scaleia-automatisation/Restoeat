"use client";

import { useActionState } from "react";
import { Bouton, ChampMotDePasse } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";

export function FormulaireCodePin({
  action: actionServeur,
  restaurantNom,
  defini,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  restaurantNom: string;
  defini: boolean;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  return (
    <form
      action={action}
      className="flex flex-col gap-3"
      noValidate
      key={etat?.ok ? "ok" : "saisie"}
    >
      <RetourFormulaire etat={etat} />
      <div className="flex flex-wrap items-end gap-3">
        <ChampMotDePasse
          nature="code"
          libelle={`Code PIN pour ${restaurantNom}`}
          name="codePin"
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          aide={
            defini
              ? "Un code est déjà défini : en saisir un nouveau le remplace."
              : "4 à 6 chiffres."
          }
          erreur={erreurChamp(etat, "codePin")}
        />
        <Bouton type="submit" variante="secondaire" enCours={enCours}>
          Enregistrer le code
        </Bouton>
      </div>
    </form>
  );
}

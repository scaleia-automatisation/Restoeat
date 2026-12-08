"use client";

import { useActionState } from "react";
import { Bouton, Champ } from "@/components/ui";
import { verifierDoubleAuthentification } from "../actions";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";

export function FormulaireCodeDoubleAuthentification({ suivant }: { suivant?: string }) {
  const [etat, action, enCours] = useActionState(verifierDoubleAuthentification, null);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      {suivant ? <input type="hidden" name="suivant" value={suivant} /> : null}
      <Champ
        libelle="Code à 6 chiffres"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        required
        autoFocus
        className="text-center text-2xl tracking-[0.5em]"
        erreur={erreurChamp(etat, "code")}
      />
      <Bouton type="submit" taille="grande" enCours={enCours}>
        Valider
      </Bouton>
    </form>
  );
}

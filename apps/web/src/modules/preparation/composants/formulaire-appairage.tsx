"use client";

import { useActionState } from "react";
import { Bouton, Champ } from "@/components/ui";
import { RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import { appairerAppareil } from "../appairage";

/** Saisie du code affiché dans l'espace restaurant (Réglages des écrans → Appairer). */
export function FormulaireAppairage() {
  const [etat, action, enCours] = useActionState(appairerAppareil, null);
  return (
    <form action={action} className="flex flex-col gap-4" aria-label="Appairer cet appareil">
      <RetourFormulaire etat={etat} />
      <Champ
        libelle="Code d'appairage"
        name="code"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={12}
        required
        className="text-center font-mono text-2xl tracking-[0.3em] uppercase"
        aide="8 caractères, valable 10 minutes."
      />
      <Bouton type="submit" disabled={enCours}>
        {enCours ? "Appairage…" : "Appairer cet écran"}
      </Bouton>
    </form>
  );
}

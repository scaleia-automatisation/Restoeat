"use client";

import { startTransition, useActionState, useState } from "react";
import { RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import { Bouton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { EtatFormulaire } from "@/lib/formulaire";
import { Drapeau } from "@/lib/langues/drapeau";
import { LANGUES, type CodeLangue } from "@/lib/langues/langues";

/** Langues proposées au client de la borne : une case par langue, avec son drapeau. */
export function FormulaireLangues({
  action: actionServeur,
  initiales,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  initiales: CodeLangue[];
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  const [choisies, setChoisies] = useState<readonly CodeLangue[]>(initiales);
  return (
    <form
      aria-label="Langues de la borne"
      className="flex flex-col gap-4"
      onSubmit={(evenement) => {
        // Avec « action », React remettrait les cases comme au chargement après l'enregistrement.
        evenement.preventDefault();
        const saisie = new FormData(evenement.currentTarget);
        startTransition(() => action(saisie));
      }}
    >
      <RetourFormulaire etat={etat} />
      <div className="grid gap-3 sm:grid-cols-3">
        {LANGUES.map(({ code, court, nom }) => {
          const cochee = choisies.includes(code);
          return (
            <label
              key={code}
              className={cn(
                "flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border-2 px-4 has-focus-visible:ring-4 has-focus-visible:ring-focus",
                cochee ? "border-marque bg-marque/5" : "border-bordure",
              )}
            >
              <input
                type="checkbox"
                name="langue"
                value={code}
                checked={cochee}
                onChange={() =>
                  setChoisies(
                    cochee ? choisies.filter((autre) => autre !== code) : [...choisies, code],
                  )
                }
                className="size-5 accent-marque"
              />
              <Drapeau langue={code} />
              <span className="font-bold">{court}</span>
              <span className="text-texte-doux">{nom}</span>
            </label>
          );
        })}
      </div>
      <Bouton type="submit" variante="secondaire" disabled={enCours} className="self-start">
        Enregistrer
      </Bouton>
    </form>
  );
}

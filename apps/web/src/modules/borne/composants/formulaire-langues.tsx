"use client";

import { startTransition, useActionState, useState } from "react";
import { RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import { cn } from "@/lib/cn";
import type { EtatFormulaire } from "@/lib/formulaire";
import { Drapeau } from "@/lib/langues/drapeau";
import { LANGUES, type CodeLangue } from "@/lib/langues/langues";

/**
 * Langues proposées au client de la borne : une case par langue, enregistrée dès qu'on la touche. La
 * dernière cochée ne se décoche pas : la borne parle toujours au moins une langue.
 */
export function FormulaireLangues({
  action: actionServeur,
  initiales,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  initiales: CodeLangue[];
}) {
  const [etat, action] = useActionState(actionServeur, null);
  const [choisies, setChoisies] = useState<readonly CodeLangue[]>(initiales);

  function basculer(code: CodeLangue) {
    const nouvelles = choisies.includes(code)
      ? choisies.filter((autre) => autre !== code)
      : [...choisies, code];
    setChoisies(nouvelles);
    const saisie = new FormData();
    for (const langue of nouvelles) saisie.append("langue", langue);
    startTransition(() => action(saisie));
  }

  return (
    <div role="group" aria-label="Langues de la borne" className="flex flex-col gap-4">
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
                checked={cochee}
                disabled={cochee && choisies.length === 1}
                onChange={() => basculer(code)}
                className="size-5 accent-marque"
              />
              <Drapeau langue={code} />
              <span className="font-bold">{court}</span>
              <span className="text-texte-doux">{nom}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Theme } from "@/lib/theme";
import { enregistrerTheme } from "./actions";

const options: { valeur: Theme; libelle: string; Icone: typeof Sun }[] = [
  { valeur: "clair", libelle: "Clair", Icone: Sun },
  { valeur: "sombre", libelle: "Sombre", Icone: Moon },
  { valeur: "systeme", libelle: "Système", Icone: Monitor },
];

/** Applique le thème immédiatement, sans attendre la réponse du serveur. */
function appliquerTheme(valeur: Theme) {
  document.documentElement.dataset.theme = valeur;
}

export function SelecteurTheme({ initial }: { initial: Theme }) {
  const [theme, setTheme] = useState<Theme>(initial);
  const [, demarrer] = useTransition();

  function choisir(valeur: Theme) {
    setTheme(valeur);
    appliquerTheme(valeur);
    demarrer(() => enregistrerTheme(valeur));
  }

  return (
    <div
      role="radiogroup"
      aria-label="Thème"
      className="inline-flex rounded-xl border border-bordure bg-surface p-1"
    >
      {options.map(({ valeur, libelle, Icone }) => (
        <button
          key={valeur}
          type="button"
          role="radio"
          aria-checked={theme === valeur}
          onClick={() => choisir(valeur)}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
            "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
            theme === valeur ? "bg-surface-relief text-texte" : "text-texte-doux hover:text-texte",
          )}
        >
          <Icone className="size-4" aria-hidden />
          {libelle}
        </button>
      ))}
    </div>
  );
}

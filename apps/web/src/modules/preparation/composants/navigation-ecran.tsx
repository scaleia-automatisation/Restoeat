"use client";

import { createContext, useEffect, type ReactNode } from "react";
import { BoutonRetour, LienTableauDeBord } from "@/components/navigation/boutons-navigation";

/** Boutons à afficher dans le bandeau de l'écran (rien sur un appareil appairé). */
export const BoutonsDeSortie = createContext<ReactNode>(null);

/**
 * Sortie d'un écran ouvert par un employé depuis son compte. Une tablette ou une télévision
 * appairée ne l'affiche pas : elle n'a accès qu'à son écran.
 */
export function NavigationEcran({
  repli,
  tableauDeBord,
}: {
  repli: string;
  tableauDeBord: string | null;
}) {
  // Quitter l'écran quitte aussi le plein écran.
  useEffect(
    () => () => {
      if (document.fullscreenElement) void document.exitFullscreen();
    },
    [],
  );
  return (
    <div className="flex flex-wrap gap-3">
      <BoutonRetour repli={repli} className="text-texte" />
      {tableauDeBord ? <LienTableauDeBord href={tableauDeBord} /> : null}
    </div>
  );
}

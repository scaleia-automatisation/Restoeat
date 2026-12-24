"use client";

import type { MouseEvent, ReactNode } from "react";
import { useRouter } from "next/navigation";

/**
 * Ligne de tableau entièrement cliquable. Le lien du numéro reste le chemin au clavier et
 * pour les lecteurs d'écran ; les liens, boutons et champs de la ligne gardent leur action.
 */
export function LigneCliquable({ href, children }: { href: string; children: ReactNode }) {
  const router = useRouter();
  function ouvrir(evenement: MouseEvent<HTMLTableRowElement>) {
    if ((evenement.target as HTMLElement).closest("a, button, input, label, select")) return;
    // Une sélection de texte n'est pas un clic.
    if (window.getSelection()?.toString()) return;
    if (evenement.ctrlKey || evenement.metaKey) {
      window.open(href, "_blank", "noopener");
      return;
    }
    router.push(href);
  }
  return (
    <tr onClick={ouvrir} className="cursor-pointer transition-colors hover:bg-surface-relief">
      {children}
    </tr>
  );
}

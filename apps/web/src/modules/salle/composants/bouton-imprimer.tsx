"use client";

import { Printer } from "lucide-react";
import { Bouton } from "@/components/ui";

/** Ouvre la fenêtre d'impression du navigateur. */
export function BoutonImprimer({ libelle = "Imprimer" }: { libelle?: string }) {
  return (
    <Bouton type="button" variante="secondaire" onClick={() => window.print()}>
      <Printer className="size-4" aria-hidden />
      {libelle}
    </Bouton>
  );
}

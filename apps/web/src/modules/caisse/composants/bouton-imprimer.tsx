"use client";

import { Bouton } from "@/components/ui";

export function BoutonImprimer() {
  return (
    <Bouton type="button" onClick={() => window.print()} className="print:hidden">
      Imprimer
    </Bouton>
  );
}

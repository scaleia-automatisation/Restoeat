"use client";

import type { ReactNode } from "react";
import type { FluxEcran } from "../flux";
import { EcranComptoir } from "./ecran-comptoir";
import { EcranPreparation } from "./ecran-preparation";
import { EcranPublic } from "./ecran-public";
import { BoutonsDeSortie } from "./navigation-ecran";

/**
 * Choisit l'affichage selon le type d'écran. `navigation` : boutons de sortie placés dans le
 * bandeau de l'écran, quand il est ouvert depuis un compte.
 */
export function Ecran({ initial, navigation }: { initial: FluxEcran; navigation?: ReactNode }) {
  return (
    <BoutonsDeSortie.Provider value={navigation}>
      <EcranSelonType initial={initial} />
    </BoutonsDeSortie.Provider>
  );
}

function EcranSelonType({ initial }: { initial: FluxEcran }) {
  if (initial.ecran.type === "statut_client") return <EcranPublic initial={initial} />;
  if (initial.ecran.type === "comptoir") return <EcranComptoir initial={initial} />;
  return <EcranPreparation initial={initial} />;
}

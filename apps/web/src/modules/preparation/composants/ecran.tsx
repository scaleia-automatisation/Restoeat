"use client";

import type { ReactNode } from "react";
import type { FluxEcran } from "../flux";
import { ApercuPropose, EnApercu } from "./apercu-ecran";
import { EcranComptoir } from "./ecran-comptoir";
import { EcranPreparation } from "./ecran-preparation";
import { EcranPublic } from "./ecran-public";
import { BoutonsDeSortie } from "./navigation-ecran";

/**
 * Choisit l'affichage selon le type d'écran. `navigation` : boutons de sortie placés dans le
 * bandeau de l'écran, avec « Aperçu », quand il est ouvert depuis un compte.
 */
export function Ecran({ initial, navigation }: { initial: FluxEcran; navigation?: ReactNode }) {
  const { id, nom, orientation } = initial.ecran;
  return (
    <BoutonsDeSortie.Provider value={navigation}>
      <ApercuPropose.Provider
        value={
          navigation
            ? { adresse: `/ecran/${id}/apercu`, nom, portrait: orientation === "portrait" }
            : null
        }
      >
        <EcranSelonType initial={initial} />
      </ApercuPropose.Provider>
    </BoutonsDeSortie.Provider>
  );
}

/** L'écran tel que l'appareil l'affiche, tenu à jour, sans son et sans rien pouvoir y toucher. */
export function EcranEnApercu({ initial }: { initial: FluxEcran }) {
  return (
    <EnApercu.Provider value={true}>
      <div inert>
        <Ecran initial={initial} />
      </div>
    </EnApercu.Provider>
  );
}

function EcranSelonType({ initial }: { initial: FluxEcran }) {
  if (initial.ecran.type === "statut_client") return <EcranPublic initial={initial} />;
  if (initial.ecran.type === "comptoir") return <EcranComptoir initial={initial} />;
  return <EcranPreparation initial={initial} />;
}

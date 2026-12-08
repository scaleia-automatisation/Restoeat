"use client";

import type { FluxEcran } from "../flux";
import { EcranComptoir } from "./ecran-comptoir";
import { EcranPreparation } from "./ecran-preparation";
import { EcranPublic } from "./ecran-public";

/** Choisit l'affichage selon le type d'écran. */
export function Ecran({ initial }: { initial: FluxEcran }) {
  if (initial.ecran.type === "statut_client") return <EcranPublic initial={initial} />;
  if (initial.ecran.type === "comptoir") return <EcranComptoir initial={initial} />;
  return <EcranPreparation initial={initial} />;
}

"use client";

import { useEffect, useState } from "react";
import { Modale } from "@/components/ui";
import { useTextes } from "@/lib/langues/contexte";
import { BoutonBorne } from "./cadre";

const SANS_GESTE_MS = 90_000;
const REPONSE_S = 20;

/**
 * Le client est parti sans finir : la borne demande s'il est là, puis repart de l'accueil. Ses
 * coordonnées ne restent pas affichées pour le client suivant.
 */
export function Inactivite({ onAbandon }: { onAbandon: () => void }) {
  const t = useTextes();
  const [demande, setDemande] = useState(false);

  useEffect(() => {
    if (demande) {
      const fin = window.setTimeout(onAbandon, REPONSE_S * 1000);
      return () => window.clearTimeout(fin);
    }
    let minuterie = 0;
    const relancer = () => {
      window.clearTimeout(minuterie);
      minuterie = window.setTimeout(() => setDemande(true), SANS_GESTE_MS);
    };
    const gestes = ["pointerdown", "keydown", "wheel", "touchmove"] as const;
    for (const geste of gestes) window.addEventListener(geste, relancer, { passive: true });
    relancer();
    return () => {
      window.clearTimeout(minuterie);
      for (const geste of gestes) window.removeEventListener(geste, relancer);
    };
  }, [demande, onAbandon]);

  return demande ? (
    <Modale
      ouverte
      titre={t.toujoursLa}
      onFermer={() => setDemande(false)}
      epure
      actions={<BoutonBorne onClick={() => setDemande(false)}>{t.continuerCommande}</BoutonBorne>}
    >
      <p className="text-lg">{t.sansReponse}</p>
    </Modale>
  ) : null;
}

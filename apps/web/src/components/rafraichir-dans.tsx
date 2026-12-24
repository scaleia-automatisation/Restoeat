"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Relit la page au moment où la carte change toute seule (ouverture ou fermeture d'une catégorie,
 * fin d'une rupture) : un écran resté ouvert se met à jour sans perdre le panier.
 */
export function RafraichirDans({ secondes }: { secondes: number | null }) {
  const router = useRouter();
  useEffect(() => {
    if (secondes === null) return;
    // Une seconde de marge ; au plus une journée d'attente, puis on relit de toute façon.
    const echeance = Date.now() + Math.min(secondes + 1, 86_400) * 1000;
    let minuterie = 0;
    const verifier = () => {
      window.clearTimeout(minuterie);
      const reste = echeance - Date.now();
      if (reste <= 0) router.refresh();
      // La relecture relance cet effet ; sans réseau, nouvel essai une minute plus tard.
      minuterie = window.setTimeout(verifier, reste > 0 ? reste : 60_000);
    };
    verifier();
    // Un appareil en veille met les minuteries en pause : on vérifie au réveil.
    document.addEventListener("visibilitychange", verifier);
    return () => {
      window.clearTimeout(minuterie);
      document.removeEventListener("visibilitychange", verifier);
    };
    // Sans dépendances : chaque relecture de la page repart de la durée que le serveur vient de donner.
  });
  return null;
}

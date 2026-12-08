"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Recharge les données de la page à intervalle régulier (suivi d'une commande en cours),
 * et aussitôt que le client revient sur l'onglet.
 */
export function Actualisation({ secondes, active }: { secondes: number; active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const minuterie = window.setInterval(() => router.refresh(), secondes * 1000);
    const auRetour = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", auRetour);
    return () => {
      window.clearInterval(minuterie);
      document.removeEventListener("visibilitychange", auRetour);
    };
  }, [router, secondes, active]);
  return null;
}

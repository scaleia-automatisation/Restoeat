"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Recharge les données de la page à intervalle régulier (suivi d'une commande en cours). */
export function Actualisation({ secondes, active }: { secondes: number; active: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const minuterie = window.setInterval(() => router.refresh(), secondes * 1000);
    return () => window.clearInterval(minuterie);
  }, [router, secondes, active]);
  return null;
}

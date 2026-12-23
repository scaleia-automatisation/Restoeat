"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { creerClientNavigateur } from "@/lib/supabase/navigateur";
import { pageSynchronisee } from "../synchro";

/** Plusieurs changements rapprochés (une commande et ses produits) ne rechargent qu'une fois. */
const REGROUPEMENT_MS = 400;
/** Sans signal temps réel (réseau coupé), la page se recharge quand même régulièrement. */
const SECOURS_MS = 30_000;

/**
 * Garde les caisses à jour entre elles et avec les écrans (R10.5) : une commande prise, préparée,
 * payée ou annulée ailleurs met la page à jour sans la recharger ni perdre une saisie en cours.
 */
export function SynchroCommandes({ restaurantId, slug }: { restaurantId: string; slug: string }) {
  const router = useRouter();
  const active = pageSynchronisee(usePathname(), slug);

  useEffect(() => {
    if (!active) return;
    const supabase = creerClientNavigateur();
    const canal = supabase.channel(`commandes-${restaurantId}`);
    let annule = false;
    let attente: number | undefined;

    const actualiser = () => {
      // Un onglet caché se met à jour dès qu'on y revient.
      if (document.visibilityState !== "visible") return;
      window.clearTimeout(attente);
      attente = window.setTimeout(() => router.refresh(), REGROUPEMENT_MS);
    };

    void (async () => {
      await supabase.realtime.setAuth();
      if (annule) return;
      const filter = `restaurant_id=eq.${restaurantId}`;
      canal
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "commandes", filter },
          actualiser,
        )
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "taches_preparation", filter },
          actualiser,
        )
        .subscribe();
    })();
    const secours = window.setInterval(actualiser, SECOURS_MS);
    document.addEventListener("visibilitychange", actualiser);
    window.addEventListener("online", actualiser);
    return () => {
      annule = true;
      window.clearTimeout(attente);
      window.clearInterval(secours);
      document.removeEventListener("visibilitychange", actualiser);
      window.removeEventListener("online", actualiser);
      void supabase.removeChannel(canal);
    };
  }, [active, restaurantId, router]);

  return null;
}

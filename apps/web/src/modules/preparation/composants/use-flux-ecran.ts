"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { creerClientNavigateur } from "@/lib/supabase/navigateur";
import { lireFlux, type FluxEcran } from "../flux";

/** Sans signal temps réel, l'écran se recharge quand même régulièrement. */
const RECHARGEMENT_MS = 15_000;

/** Bip court (sans fichier son). */
export function bip(frequence = 880) {
  try {
    const contexte = new AudioContext();
    const oscillateur = contexte.createOscillator();
    const volume = contexte.createGain();
    oscillateur.frequency.value = frequence;
    volume.gain.value = 0.15;
    oscillateur.connect(volume).connect(contexte.destination);
    oscillateur.start();
    oscillateur.stop(contexte.currentTime + 0.2);
    oscillateur.onended = () => void contexte.close();
  } catch {
    // Son bloqué par le navigateur tant que personne n'a touché l'écran.
  }
}

/**
 * Flux d'un écran tenu à jour : temps réel (avec les règles d'accès de la session),
 * rechargement régulier en secours, indicateur de connexion et horloge.
 * `signal` dit si le nouveau flux mérite un son (nouvelle commande, commande prête).
 */
export function useFluxEcran(
  initial: FluxEcran,
  signal: (ancien: FluxEcran, nouveau: FluxEcran) => boolean,
) {
  const [flux, setFlux] = useState(initial);
  const [enLigne, setEnLigne] = useState(true);
  const [maintenant, setMaintenant] = useState(() => Date.now());
  const supabase = useMemo(() => creerClientNavigateur(), []);
  const ecranId = initial.ecran.id;
  const restaurantId = initial.ecran.restaurant_id;
  const dernier = useRef(initial);
  const signalRef = useRef(signal);
  useEffect(() => {
    signalRef.current = signal;
  });

  const charger = useCallback(async () => {
    const { data, error } = await supabase.rpc("flux_ecran", { ecran: ecranId });
    if (error || !data) {
      setEnLigne(false);
      return;
    }
    const nouveau = lireFlux(data);
    if (nouveau.ecran.parametres.son && signalRef.current(dernier.current, nouveau)) bip();
    dernier.current = nouveau;
    setFlux(nouveau);
    setEnLigne(true);
    setMaintenant(Date.now());
  }, [supabase, ecranId]);

  useEffect(() => {
    let annule = false;
    const canal = supabase.channel(`ecran-${ecranId}`);
    void (async () => {
      await supabase.realtime.setAuth();
      if (annule) return;
      canal
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "taches_preparation",
            filter: `restaurant_id=eq.${restaurantId}`,
          },
          () => void charger(),
        )
        .subscribe((statut) => {
          if (statut === "SUBSCRIBED") void charger();
          if (statut === "CHANNEL_ERROR" || statut === "TIMED_OUT") setEnLigne(false);
        });
    })();
    const minuterie = setInterval(() => void charger(), RECHARGEMENT_MS);
    const horloge = setInterval(() => setMaintenant(Date.now()), 20_000);
    const horsLigne = () => setEnLigne(false);
    const retour = () => void charger();
    window.addEventListener("offline", horsLigne);
    window.addEventListener("online", retour);
    return () => {
      annule = true;
      clearInterval(minuterie);
      clearInterval(horloge);
      window.removeEventListener("offline", horsLigne);
      window.removeEventListener("online", retour);
      void supabase.removeChannel(canal);
    };
  }, [supabase, ecranId, restaurantId, charger]);

  return { flux, enLigne, maintenant, charger, supabase };
}

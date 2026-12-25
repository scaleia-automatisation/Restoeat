"use client";

import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { creerClientNavigateur } from "@/lib/supabase/navigateur";
import { texteSonnerie, type Sonnerie } from "@/modules/commandes/son-alerte";
import { bip, signalerDansOnglet, sonner } from "@/modules/commandes/sonnerie";
import { lireFlux, type FluxEcran } from "../flux";
import { EnApercu } from "./apercu-ecran";
import type { AlerteEcran } from "./sonnerie-ecran";

/** Sans signal temps réel, l'écran se recharge quand même régulièrement. */
const RECHARGEMENT_MS = 15_000;

/**
 * Flux d'un écran tenu à jour : temps réel (avec les règles d'accès de la session),
 * rechargement régulier en secours, indicateur de connexion et horloge.
 * `signal` rend les commandes qui méritent un son (nouvelles, ou prêtes), ou rien.
 * `bipSeul` : l'écran des clients garde un simple bip, sans la voix destinée à l'équipe.
 */
export function useFluxEcran(
  initial: FluxEcran,
  signal: (ancien: FluxEcran, nouveau: FluxEcran) => Sonnerie | null,
  { bipSeul = false } = {},
) {
  const apercu = useContext(EnApercu);
  const [flux, setFlux] = useState(initial);
  const [alerte, setAlerte] = useState<AlerteEcran | null>(null);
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
    const sonnerie = signalRef.current(dernier.current, nouveau);
    if (sonnerie) {
      setAlerte({ ...sonnerie, le: Date.now() });
      if (!bipSeul && !apercu)
        signalerDansOnglet(`${nouveau.ecran.nom} : ${texteSonnerie(sonnerie)}`);
      if (nouveau.ecran.parametres.son && !apercu) {
        if (bipSeul) bip();
        else void sonner(nouveau.ecran.restaurant_id, sonnerie);
      }
    }
    dernier.current = nouveau;
    setFlux(nouveau);
    setEnLigne(true);
    setMaintenant(Date.now());
  }, [supabase, ecranId, bipSeul, apercu]);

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

  return { flux, alerte, enLigne, maintenant, charger, supabase };
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LocateFixed } from "lucide-react";
import { Bouton } from "@/components/ui";

/** Recherche autour de la position du visiteur (la position ne quitte pas l'adresse de la page). */
export function AutourDeMoi() {
  const router = useRouter();
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  function localiser() {
    if (!("geolocation" in navigator)) {
      setErreur("La localisation n'est pas disponible sur cet appareil.");
      return;
    }
    setEnCours(true);
    setErreur(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude.toFixed(4);
        const lng = position.coords.longitude.toFixed(4);
        router.push(`/restaurants?lat=${lat}&lng=${lng}`);
      },
      () => {
        setEnCours(false);
        setErreur("Position refusée : cherchez plutôt par ville.");
      },
      { timeout: 10_000, maximumAge: 300_000 },
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <Bouton type="button" variante="secondaire" onClick={localiser} enCours={enCours}>
        <LocateFixed className="size-4" aria-hidden />
        Autour de moi
      </Bouton>
      {erreur ? <p className="text-sm text-danger">{erreur}</p> : null}
    </div>
  );
}

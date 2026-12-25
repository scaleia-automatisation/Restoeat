"use client";

import { useContext } from "react";
import { Flame, Maximize, Wifi, WifiOff } from "lucide-react";
import { Bouton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { BoutonApercuDuBandeau } from "./apercu-ecran";
import { BoutonsDeSortie } from "./navigation-ecran";

/** Bandeau commun aux écrans : boutons de sortie, nom, mode rush, indicateur de connexion, aperçu, plein écran. */
export function EnTeteEcran({
  nom,
  enLigne,
  rushJusquAu,
  sonnerie,
  className,
}: {
  nom: string;
  enLigne: boolean;
  rushJusquAu?: string | null;
  /** Dernière commande annoncée et réglage du son. */
  sonnerie?: React.ReactNode;
  className?: string;
}) {
  const navigation = useContext(BoutonsDeSortie);
  return (
    <header
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 border-b border-bordure bg-surface px-4 py-3",
        className,
      )}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {navigation}
        <h1 className="text-xl font-bold">{nom}</h1>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {rushJusquAu ? (
          <span className="flex items-center gap-1.5 rounded-full bg-alerte-doux px-3 py-1 text-sm font-medium text-alerte">
            <Flame className="size-4" aria-hidden />
            Rush jusqu&apos;à{" "}
            {new Date(rushJusquAu).toLocaleTimeString("fr-FR", {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
        ) : null}
        <span
          role="status"
          className={cn(
            "flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium",
            enLigne ? "bg-succes-doux text-succes" : "bg-danger-doux text-danger",
          )}
        >
          {enLigne ? (
            <Wifi className="size-4" aria-hidden />
          ) : (
            <WifiOff className="size-4" aria-hidden />
          )}
          {enLigne ? "En ligne" : "Hors ligne"}
        </span>
        <BoutonApercuDuBandeau />
        <Bouton
          type="button"
          variante="secondaire"
          onClick={() => void document.documentElement.requestFullscreen?.()}
          aria-label="Plein écran"
        >
          <Maximize className="size-4" aria-hidden />
        </Bouton>
      </div>
      {sonnerie ? (
        <div className="flex min-w-0 flex-wrap items-center gap-3">{sonnerie}</div>
      ) : null}
    </header>
  );
}

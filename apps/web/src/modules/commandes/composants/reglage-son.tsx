"use client";

import { useSyncExternalStore } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/cn";
import { LIBELLES_SONS, lireSonAlerte, type SonAlerte } from "../son-alerte";
import {
  abonnerSon,
  alerteManquee,
  enregistrerSon,
  jouerSon,
  lireEtatVoix,
  lireSon,
  sonDebloque,
  type EtatVoix,
} from "../sonnerie";

/** Son des nouvelles commandes sur cet appareil : choix, et ce qui l'empêche de sonner. */
export function ReglageSon({
  restaurantId,
  libelleVisible = true,
}: {
  restaurantId: string;
  libelleVisible?: boolean;
}) {
  const son = useSyncExternalStore(
    abonnerSon,
    () => lireSon(restaurantId),
    () => "bip" as SonAlerte,
  );
  const debloque = useSyncExternalStore(abonnerSon, sonDebloque, () => true);
  const manquee = useSyncExternalStore(abonnerSon, alerteManquee, () => false);
  const voix = useSyncExternalStore(abonnerSon, lireEtatVoix, () => "ok" as EtatVoix);
  const Icone = son === "aucun" ? VolumeX : Volume2;

  function choisir(valeur: SonAlerte) {
    enregistrerSon(restaurantId, valeur);
    jouerSon(valeur, {
      nature: "nouvelle",
      commandes: [{ id: "essai", numero: "S1", mode: "sur_place" }],
    });
  }

  return (
    <>
      <label className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-texte-doux">
        <Icone className="size-4 shrink-0" aria-hidden />
        <span className={cn(!libelleVisible && "sr-only")}>Son des nouvelles commandes</span>
        <select
          value={son}
          onChange={(evenement) => choisir(lireSonAlerte(evenement.target.value))}
          className="h-9 min-w-0 max-w-full rounded-lg border border-bordure bg-surface px-2 text-texte"
        >
          {(Object.keys(LIBELLES_SONS) as SonAlerte[]).map((valeur) => (
            <option key={valeur} value={valeur}>
              {LIBELLES_SONS[valeur]}
            </option>
          ))}
        </select>
      </label>
      {son !== "aucun" && !debloque ? (
        <button
          type="button"
          className={cn(
            "flex min-h-9 items-center gap-1.5 rounded-lg px-2 py-1 text-left text-sm",
            // Discret tant que rien n'a été manqué.
            manquee ? "bg-alerte font-semibold text-white" : "text-texte-doux",
          )}
        >
          <VolumeX className="size-4 shrink-0" aria-hidden />
          {manquee
            ? "Son coupé : touchez l'écran pour l'activer"
            : "Touchez l'écran une fois pour le son"}
        </button>
      ) : son === "voix" && voix !== "ok" ? (
        <p role="alert" className="text-sm font-medium text-alerte">
          {voix === "absente"
            ? "Pas de voix française sur cet appareil : un bip la remplace."
            : "La voix ne répond pas : un bip la remplace."}
        </p>
      ) : null}
    </>
  );
}

"use client";

import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

const ONGLETS = [
  { cle: "profils", libelle: "Remise par profil" },
  { cle: "motifs", libelle: "Motifs" },
] as const;

/** Deux onglets : les profils et leur remise, puis les motifs. */
export function OngletsRemise({ profils, motifs }: { profils: ReactNode; motifs: ReactNode }) {
  const [onglet, setOnglet] = useState<(typeof ONGLETS)[number]["cle"]>("profils");
  const id = useId();
  const contenus = { profils, motifs };
  return (
    <>
      <div role="tablist" aria-label="Remise" className="grid grid-cols-2 gap-2 sm:max-w-md">
        {ONGLETS.map(({ cle, libelle }) => (
          <button
            key={cle}
            type="button"
            role="tab"
            id={`${id}-${cle}`}
            aria-selected={onglet === cle}
            aria-controls={`${id}-${cle}-contenu`}
            onClick={() => setOnglet(cle)}
            className={cn(
              "min-h-12 rounded-xl border px-3 text-sm font-semibold sm:text-base",
              "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
              onglet === cle
                ? "border-marque bg-marque text-sur-marque"
                : "border-bordure bg-surface hover:bg-surface-relief",
            )}
          >
            {libelle}
          </button>
        ))}
      </div>
      {ONGLETS.map(({ cle }) => (
        <div
          key={cle}
          role="tabpanel"
          id={`${id}-${cle}-contenu`}
          aria-labelledby={`${id}-${cle}`}
          hidden={onglet !== cle}
          className="mt-4"
        >
          {contenus[cle]}
        </div>
      ))}
    </>
  );
}

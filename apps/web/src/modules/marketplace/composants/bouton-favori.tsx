"use client";

import { useSyncExternalStore } from "react";
import { Heart } from "lucide-react";
import { cn } from "@/lib/cn";

const CLE = "eatresto:favoris";
const EVENEMENT = "eatresto:favoris";

/** Favoris gardés dans ce navigateur (liste de slugs) : pas besoin de compte. */
function lireFavoris(): string {
  try {
    return window.localStorage.getItem(CLE) ?? "[]";
  } catch {
    return "[]";
  }
}

function abonner(rappel: () => void) {
  window.addEventListener(EVENEMENT, rappel);
  window.addEventListener("storage", rappel);
  return () => {
    window.removeEventListener(EVENEMENT, rappel);
    window.removeEventListener("storage", rappel);
  };
}

function liste(brut: string): string[] {
  try {
    const valeur: unknown = JSON.parse(brut);
    return Array.isArray(valeur) ? valeur.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

/** Cœur « favori » d'une carte restaurant ; au-dessus du lien qui couvre la carte. */
export function BoutonFavori({ slug, nom }: { slug: string; nom: string }) {
  const brut = useSyncExternalStore(abonner, lireFavoris, () => "[]");
  const favori = liste(brut).includes(slug);
  const basculer = () => {
    const actuels = liste(lireFavoris());
    const suivants = favori ? actuels.filter((s) => s !== slug) : [...actuels, slug];
    try {
      window.localStorage.setItem(CLE, JSON.stringify(suivants));
    } catch {
      return;
    }
    window.dispatchEvent(new Event(EVENEMENT));
  };
  return (
    <button
      type="button"
      onClick={basculer}
      aria-pressed={favori}
      aria-label={favori ? `Retirer ${nom} des favoris` : `Ajouter ${nom} aux favoris`}
      className="relative z-10 -m-2 shrink-0 rounded-full p-2 text-texte-doux hover:text-marque"
    >
      <Heart className={cn("size-6 sm:size-5", favori && "fill-marque text-marque")} aria-hidden />
    </button>
  );
}

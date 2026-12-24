"use client";

import { useSyncExternalStore } from "react";
import { COMMANDES_PAR_PAGE } from "../flux";

/** Toujours 2 rangées : 2, 3 ou 4 blocs par rangée. Mêmes largeurs que les colonnes de la grille. */
const DEUX_COLONNES = "(min-width: 40rem) and (max-width: 55.99rem)";
const TROIS_COLONNES = "(min-width: 56rem) and (max-width: 79.99rem)";

function abonner(prevenir: () => void) {
  const largeurs = [DEUX_COLONNES, TROIS_COLONNES].map((requete) => window.matchMedia(requete));
  largeurs.forEach((largeur) => largeur.addEventListener("change", prevenir));
  return () => largeurs.forEach((largeur) => largeur.removeEventListener("change", prevenir));
}

function lire() {
  if (window.matchMedia(DEUX_COLONNES).matches) return 4;
  if (window.matchMedia(TROIS_COLONNES).matches) return 6;
  // Ordinateur (2 × 4), ou téléphone : la page défile, 8 commandes à la suite.
  return COMMANDES_PAR_PAGE;
}

/** Nombre de commandes qui tiennent sur l'écran, sans faire défiler la page. */
export function useCommandesParPage(portrait: boolean): number {
  const nombre = useSyncExternalStore(abonner, lire, () => COMMANDES_PAR_PAGE);
  // Un écran réglé en portrait garde 2 colonnes, quelle que soit sa largeur.
  return portrait ? Math.min(nombre, 4) : nombre;
}

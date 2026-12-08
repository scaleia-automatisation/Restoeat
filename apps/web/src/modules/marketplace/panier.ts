"use client";

import { useSyncExternalStore } from "react";
import type { LignePanier } from "@/modules/commandes/composants/composer-produit";

export type { LignePanier };

/**
 * Panier du client, gardé sur son appareil (un panier par restaurant). Les prix affichés
 * ici ne servent qu'à l'affichage : la base recalcule tout à la validation.
 */
const EVENEMENT = "restoeat:panier";
const VIDE: LignePanier[] = [];
const cache = new Map<string, { brut: string | null; lignes: LignePanier[] }>();

function cle(slug: string) {
  return `restoeat:panier:${slug}`;
}

export function lirePanier(slug: string): LignePanier[] {
  if (typeof window === "undefined") return VIDE;
  const brut = window.localStorage.getItem(cle(slug));
  const connu = cache.get(slug);
  if (connu && connu.brut === brut) return connu.lignes;
  let lignes: LignePanier[] = VIDE;
  try {
    const lu: unknown = brut ? JSON.parse(brut) : [];
    lignes = Array.isArray(lu) ? (lu as LignePanier[]).slice(0, 100) : VIDE;
  } catch {
    lignes = VIDE;
  }
  cache.set(slug, { brut, lignes });
  return lignes;
}

export function ecrirePanier(slug: string, lignes: LignePanier[]) {
  if (lignes.length === 0) window.localStorage.removeItem(cle(slug));
  else window.localStorage.setItem(cle(slug), JSON.stringify(lignes.slice(0, 100)));
  window.dispatchEvent(new Event(EVENEMENT));
}

export function ajouterAuPanier(slug: string, ligne: Omit<LignePanier, "cleLocale">) {
  const lignes = lirePanier(slug);
  // Même produit, même variante, mêmes choix, sans instructions : on augmente la quantité.
  const signature = JSON.stringify([ligne.produitId, ligne.varianteId, ligne.options]);
  const existante = lignes.find(
    (l) =>
      !l.instructions &&
      !ligne.instructions &&
      JSON.stringify([l.produitId, l.varianteId, l.options]) === signature,
  );
  ecrirePanier(
    slug,
    existante
      ? lignes.map((l) =>
          l === existante ? { ...l, quantite: Math.min(99, l.quantite + ligne.quantite) } : l,
        )
      : [...lignes, { ...ligne, cleLocale: crypto.randomUUID() }],
  );
}

function abonner(rappel: () => void) {
  window.addEventListener(EVENEMENT, rappel);
  window.addEventListener("storage", rappel);
  return () => {
    window.removeEventListener(EVENEMENT, rappel);
    window.removeEventListener("storage", rappel);
  };
}

export function usePanier(slug: string): LignePanier[] {
  return useSyncExternalStore(
    abonner,
    () => lirePanier(slug),
    () => VIDE,
  );
}

export function totalPanier(lignes: LignePanier[]): number {
  return lignes.reduce((total, ligne) => total + ligne.prixUnitaire * ligne.quantite, 0);
}

export function nombreArticles(lignes: LignePanier[]): number {
  return lignes.reduce((total, ligne) => total + ligne.quantite, 0);
}

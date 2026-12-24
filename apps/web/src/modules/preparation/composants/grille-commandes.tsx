"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";

const ESPACE = 12;
const useEffetDePlacement = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * Commandes de gauche à droite puis en dessous, chacune à la hauteur de son contenu.
 * Chaque bloc se place juste sous celui de sa colonne : une longue commande ne laisse pas de vide
 * à côté d'elle. Avant la mesure (ou sans JavaScript), la grille reste en rangées ordinaires.
 */
export function GrilleCommandes({
  cles,
  className,
  children,
}: {
  /** Clés des cartes affichées, pour replacer les blocs quand elles changent. */
  cles: string[];
  className?: string;
  children: ReactNode;
}) {
  const liste = useRef<HTMLUListElement>(null);
  const signature = cles.join(" ");

  useEffetDePlacement(() => {
    const grille = liste.current;
    if (!grille) return;
    const blocs = [...grille.children] as HTMLElement[];

    function placer() {
      if (!grille) return;
      const colonnes = getComputedStyle(grille).gridTemplateColumns.split(" ").length;
      const hauteurs = blocs.map((bloc) => Math.ceil(bloc.getBoundingClientRect().height));
      grille.style.gridAutoRows = "1px";
      grille.style.gridAutoFlow = "dense";
      grille.style.rowGap = "0";
      blocs.forEach((bloc, rang) => {
        bloc.style.gridColumn = String((rang % colonnes) + 1);
        bloc.style.gridRowEnd = `span ${hauteurs[rang]! + ESPACE}`;
      });
    }

    placer();
    const observateur = new ResizeObserver(placer);
    observateur.observe(grille);
    blocs.forEach((bloc) => observateur.observe(bloc));
    return () => observateur.disconnect();
  }, [signature]);

  return (
    <ul
      ref={liste}
      aria-label="Commandes en préparation"
      className={cn("grid grid-cols-1 items-start gap-3 sm:grid-cols-2", className)}
    >
      {children}
    </ul>
  );
}

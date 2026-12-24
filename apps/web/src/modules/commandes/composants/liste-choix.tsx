import { cn } from "@/lib/cn";

/** Regroupe les choix par étape, dans l'ordre reçu : une ligne « Tomates, Oignons rouges » par étape. */
export function lignesParEtape(choix: { etape: string; libelle: string }[]): string[] {
  const etapes = new Map<string, string[]>();
  for (const { etape, libelle } of choix) {
    etapes.set(etape, [...(etapes.get(etape) ?? []), libelle]);
  }
  return [...etapes.values()].map((libelles) => libelles.join(", "));
}

/**
 * Ce que contient un produit personnalisé (R5.16) : une ligne par étape, en gras, sans le titre de
 * l'étape. Le nom du produit, écrit au-dessus, est plus grand.
 */
export function ListeChoix({ lignes, className }: { lignes: string[]; className?: string }) {
  if (lignes.length === 0) return null;
  return (
    <span className={cn("flex flex-col text-sm font-bold break-words", className)}>
      {lignes.map((ligne, rang) => (
        <span key={rang}>{ligne}</span>
      ))}
    </span>
  );
}

import { Fragment } from "react";
import { cn } from "@/lib/cn";

/** Regroupe les choix par étape, dans l'ordre reçu : une ligne « Tomates, Oignons rouges » par étape. */
export function lignesParEtape(choix: { etape: string; libelle: string }[]): string[] {
  const etapes = new Map<string, string[]>();
  for (const { etape, libelle } of choix) {
    etapes.set(etape, [...(etapes.get(etape) ?? []), libelle]);
  }
  return [...etapes.values()].map((libelles) => libelles.join(", "));
}

/** Met les choix à la suite, avec une majuscule au début : « Pain noir, Tomates, Œuf ». */
export function enPhrase(libelles: string[]): string {
  const phrase = libelles.join(", ");
  return phrase.charAt(0).toLocaleUpperCase("fr") + phrase.slice(1);
}

/**
 * « Tomates, Oignons rouges » : le retour à la ligne se fait entre deux ingrédients, jamais au milieu
 * d'un nom (« Oignons / rouges »), sauf si ce nom est à lui seul plus large que la ligne.
 */
export function LigneDeChoix({ children }: { children: string }) {
  return children.split(/(?<=,) /).map((nom, rang) => (
    <Fragment key={rang}>
      {rang > 0 ? " " : null}
      <span className="inline-block max-w-full">{nom}</span>
    </Fragment>
  ));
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
        <span key={rang}>
          <LigneDeChoix>{ligne}</LigneDeChoix>
        </span>
      ))}
    </span>
  );
}

import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Carte({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("rounded-2xl border border-bordure bg-surface p-5 shadow-sm", className)}
      {...props}
    />
  );
}

export function TitreCarte({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn("text-base font-semibold text-texte", className)} {...props} />;
}

export function DescriptionCarte({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("mt-1 text-sm text-texte-doux", className)} {...props} />;
}

/**
 * Titre de bloc sur bandeau rouge, en haut d'une `Carte` et sur toute sa largeur.
 * `children` : le titre ; `complement` : un badge d'état affiché à côté.
 */
export function BandeauCarte({
  children,
  complement,
}: {
  children: ReactNode;
  complement?: ReactNode;
}) {
  return (
    <div className="-mx-5 -mt-5 mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-t-[calc(1rem-1px)] bg-marque px-5 py-3 text-sur-marque">
      <h2 className="text-lg font-bold">{children}</h2>
      {complement}
    </div>
  );
}

import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { ImagePublique } from "@/modules/marketplace/composants/image-publique";

/**
 * En-tête de vitrine façon profil : la couverture en bannière, le logo qui chevauche
 * son bas (bordure + ombre), et le nom à côté du logo (en dessous sur mobile).
 * Sans logo, l'initiale du restaurant le remplace pour garder la même mise en page.
 */
export function BanniereProfil({
  nom,
  logo,
  couverture,
  compacte = false,
  children,
  className,
}: {
  nom: string;
  logo: string | null;
  couverture: string | null;
  /** Version réduite, pour l'aperçu dans l'espace restaurateur. */
  compacte?: boolean;
  /** Contenu affiché sous le nom (cuisines, badges…). */
  children?: ReactNode;
  className?: string;
}) {
  const initiale = nom.trim().charAt(0).toUpperCase() || "?";
  return (
    <div className={cn("relative", className)}>
      <div
        className={cn(
          "relative overflow-hidden bg-surface-relief",
          compacte ? "h-28 sm:h-36" : "h-40 sm:h-56",
        )}
      >
        <ImagePublique chemin={couverture} className="h-full w-full" />
      </div>
      <div
        data-testid="logo-vitrine"
        className={cn(
          "absolute z-10 grid -translate-y-1/2 place-items-center overflow-hidden rounded-2xl bg-white shadow-lg ring-4 ring-surface",
          compacte
            ? "left-4 top-28 size-16 sm:top-36 sm:size-20"
            : "left-5 top-40 size-20 sm:top-56 sm:size-28",
        )}
      >
        {logo ? (
          <ImagePublique
            chemin={logo}
            alt={`Logo de ${nom}`}
            className="size-full object-contain"
          />
        ) : (
          <span
            aria-hidden
            className={cn(
              "grid size-full place-items-center bg-marque font-bold text-sur-marque",
              compacte ? "text-2xl" : "text-3xl sm:text-4xl",
            )}
          >
            {initiale}
          </span>
        )}
      </div>
      <div
        className={cn(
          "flex min-w-0 flex-col gap-1",
          compacte
            ? "px-4 pb-4 pt-11 sm:min-h-14 sm:pl-[7.5rem] sm:pt-3"
            : "px-5 pb-5 pt-13 sm:min-h-[4.5rem] sm:pl-[9.75rem] sm:pt-3",
        )}
      >
        {compacte ? (
          <p className="truncate text-lg font-bold">{nom}</p>
        ) : (
          <h1 className="text-2xl font-bold break-words">{nom}</h1>
        )}
        {children}
      </div>
    </div>
  );
}

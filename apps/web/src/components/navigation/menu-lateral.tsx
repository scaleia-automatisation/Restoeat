"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

export interface LienMenu {
  href: string;
  libelle: string;
  /** Module pas encore construit : affiché avec la mention « Bientôt ». */
  bientot?: boolean;
  /** Lien actif seulement sur l'adresse exacte (page d'accueil d'un espace). */
  exact?: boolean;
}

export interface GroupeMenu {
  libelle: string;
  liens: LienMenu[];
}

/** Menu latéral (ordinateur, tablette) ou défilant (téléphone), commun aux espaces connectés. */
export function MenuLateral({ libelle, groupes }: { libelle: string; groupes: GroupeMenu[] }) {
  const chemin = usePathname();
  return (
    <nav aria-label={libelle} className="flex gap-1 overflow-x-auto lg:flex-col lg:gap-4">
      {groupes
        .filter((groupe) => groupe.liens.length > 0)
        .map((groupe) => (
          <div key={groupe.libelle} className="flex gap-1 lg:flex-col">
            <p className="hidden px-3 text-xs font-semibold uppercase tracking-wide text-texte-doux lg:block">
              {groupe.libelle}
            </p>
            {groupe.liens.map((lien) => {
              const actif = lien.exact
                ? chemin === lien.href
                : chemin === lien.href || chemin.startsWith(`${lien.href}/`);
              return (
                <Link
                  key={lien.href}
                  href={lien.href}
                  aria-current={actif ? "page" : undefined}
                  className={cn(
                    "flex shrink-0 items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap",
                    actif ? "bg-marque text-sur-marque" : "hover:bg-surface-relief",
                    lien.bientot && !actif && "text-texte-doux",
                  )}
                >
                  {lien.libelle}
                  {lien.bientot ? (
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[0.65rem] font-semibold",
                        actif ? "bg-sur-marque/20" : "bg-surface-relief",
                      )}
                    >
                      Bientôt
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </div>
        ))}
    </nav>
  );
}

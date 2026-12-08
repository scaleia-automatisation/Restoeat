"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { LIBELLES_GROUPES, type EntreeNavigation } from "../navigation";

/** Menu latéral (ordinateur, tablette) ou défilant (téléphone) de l'espace restaurant. */
export function NavigationRestaurant({
  slug,
  entrees,
}: {
  slug: string;
  entrees: EntreeNavigation[];
}) {
  const chemin = usePathname();
  const groupes = Object.entries(LIBELLES_GROUPES)
    .map(([groupe, libelle]) => ({
      libelle,
      entrees: entrees.filter((entree) => entree.groupe === groupe),
    }))
    .filter((groupe) => groupe.entrees.length > 0);

  return (
    <nav
      aria-label="Menu du restaurant"
      className="flex gap-1 overflow-x-auto lg:flex-col lg:gap-4"
    >
      {groupes.map((groupe) => (
        <div key={groupe.libelle} className="flex gap-1 lg:flex-col">
          <p className="hidden px-3 text-xs font-semibold uppercase tracking-wide text-texte-doux lg:block">
            {groupe.libelle}
          </p>
          {groupe.entrees.map((entree) => {
            const href = `/app/${slug}/${entree.segment}`;
            const actif = chemin === href || chemin.startsWith(`${href}/`);
            return (
              <Link
                key={entree.segment}
                href={href}
                aria-current={actif ? "page" : undefined}
                className={cn(
                  "flex shrink-0 items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap",
                  actif ? "bg-marque text-sur-marque" : "hover:bg-surface-relief",
                  entree.blocAVenir && !actif && "text-texte-doux",
                )}
              >
                {entree.libelle}
                {entree.blocAVenir ? (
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

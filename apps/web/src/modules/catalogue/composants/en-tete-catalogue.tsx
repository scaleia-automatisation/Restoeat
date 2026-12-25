import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

const ONGLETS = [
  { cle: "produits", libelle: "Produits", segment: "" },
  { cle: "groupes", libelle: "Groupes", segment: "/groupes" },
  { cle: "articles", libelle: "Articles", segment: "/articles" },
  { cle: "variantes", libelle: "Variantes", segment: "/variantes" },
  { cle: "modeles", libelle: "Mes modèles", segment: "/modeles" },
  { cle: "archives", libelle: "Archivés", segment: "/archives" },
] as const;

/** Titre du catalogue et ses onglets : Produits, Groupes, Articles, Variantes, Mes modèles et Archivés. */
export function EnTeteCatalogue({
  slug,
  actif,
  children,
}: {
  slug: string;
  actif: (typeof ONGLETS)[number]["cle"];
  /** Bouton à droite du titre. */
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Catalogue</h1>
        {children}
      </div>
      <nav
        aria-label="Onglets du catalogue"
        className="grid grid-cols-3 gap-1 rounded-xl bg-surface-relief p-1 sm:flex sm:w-fit"
      >
        {ONGLETS.map(({ cle, libelle, segment }) => (
          <Link
            key={cle}
            href={`/app/${slug}/catalogue${segment}`}
            aria-current={cle === actif ? "page" : undefined}
            className={cn(
              "flex h-11 items-center justify-center rounded-lg text-xs font-semibold min-[400px]:text-sm sm:px-5",
              "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
              cle === actif ? "bg-marque text-sur-marque" : "text-texte hover:bg-surface",
            )}
          >
            {libelle}
          </Link>
        ))}
      </nav>
    </div>
  );
}

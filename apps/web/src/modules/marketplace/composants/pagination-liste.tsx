import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";
import { numerosDePages } from "@/modules/marketplace/pagination";

const BASE =
  "inline-flex h-10 min-w-10 items-center justify-center gap-1 rounded-xl border px-3 text-sm";

/** Pagination de la liste : précédente, numéros de page, suivante (liens GET partageables). */
export function PaginationListe({
  page,
  pages,
  lien,
}: {
  page: number;
  pages: number;
  lien: (page: number) => string;
}) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center justify-center gap-2">
      {page > 1 ? (
        <Link
          href={lien(page - 1)}
          rel="prev"
          className={cn(BASE, "border-bordure bg-surface hover:border-marque")}
        >
          <ChevronLeft className="size-4" aria-hidden />
          <span className="hidden sm:inline">Précédente</span>
          <span className="sr-only sm:hidden">Page précédente</span>
        </Link>
      ) : null}
      {numerosDePages(page, pages).map((numero, i) =>
        numero === null ? (
          <span key={`saut-${i}`} className="px-1 text-texte-doux" aria-hidden>
            …
          </span>
        ) : (
          <Link
            key={numero}
            href={lien(numero)}
            aria-current={numero === page ? "page" : undefined}
            aria-label={`Page ${numero}`}
            className={cn(
              BASE,
              numero === page
                ? "border-marque bg-marque font-semibold text-sur-marque"
                : "border-bordure bg-surface hover:border-marque",
            )}
          >
            {numero}
          </Link>
        ),
      )}
      {page < pages ? (
        <Link
          href={lien(page + 1)}
          rel="next"
          className={cn(BASE, "border-bordure bg-surface hover:border-marque")}
        >
          <span className="hidden sm:inline">Suivante</span>
          <span className="sr-only sm:hidden">Page suivante</span>
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      ) : null}
    </nav>
  );
}

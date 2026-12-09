import Link from "next/link";
import { cn } from "@/lib/cn";

/**
 * Puces de filtre par cuisine, précédées de « Tous » (aucun filtre). La puce active est
 * mise en avant ; chaque puce affiche son nombre de restaurants entre parenthèses.
 */
export function FiltresCuisines({
  cuisines,
  total,
  active = "",
  lien,
}: {
  cuisines: { nom: string; slug: string; restaurants: number }[];
  total: number;
  active?: string;
  lien: (cuisine: string) => string;
}) {
  const puces = [
    { nom: "Tous", slug: "", restaurants: total },
    ...cuisines.filter((cuisine) => cuisine.restaurants > 0),
  ];
  return (
    <nav aria-label="Cuisines" className="flex flex-wrap gap-2">
      {puces.map((puce) => {
        const choisie = puce.slug === active;
        return (
          <Link
            key={puce.slug || "tous"}
            href={lien(puce.slug)}
            aria-current={choisie ? "page" : undefined}
            className={cn(
              "rounded-full border px-4 py-2 text-sm",
              choisie
                ? "border-marque bg-marque text-sur-marque"
                : "border-bordure bg-surface hover:border-marque",
            )}
          >
            {puce.nom}{" "}
            <span className={choisie ? "opacity-80" : "text-texte-doux"}>({puce.restaurants})</span>
          </Link>
        );
      })}
    </nav>
  );
}

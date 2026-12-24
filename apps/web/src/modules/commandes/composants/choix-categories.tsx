import { UtensilsCrossed } from "lucide-react";
import { BIENTOT, VoileBientot } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { CategorieCaisse } from "../requetes";
import { DefilementHorizontal } from "./defilement-horizontal";

/**
 * Catégories de la carte à la caisse. Dès qu'une catégorie a une image, toutes deviennent des
 * vignettes (une icône remplace l'image manquante) ; sinon, de simples boutons de texte.
 */
export function ChoixCategories({
  categories,
  choisie,
  onChoisir,
}: {
  categories: CategorieCaisse[];
  choisie: string | null;
  onChoisir: (id: string) => void;
}) {
  const enVignettes = categories.some((categorie) => categorie.image);
  return (
    <DefilementHorizontal nom="Catégories">
      {categories.map((categorie) => {
        const active = categorie.id === choisie;
        return (
          <button
            key={categorie.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChoisir(categorie.id)}
            className={cn(
              "relative shrink-0 border text-sm font-semibold",
              enVignettes
                ? "flex w-32 flex-col overflow-hidden rounded-2xl"
                : "rounded-full px-4 py-2",
              active ? "border-marque bg-marque text-white" : "border-bordure bg-surface",
            )}
          >
            {enVignettes ? (
              <>
                {categorie.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- image publique du stockage Supabase
                  <img src={categorie.image} alt="" className="h-20 w-full object-cover" />
                ) : (
                  <span className="flex h-20 w-full items-center justify-center bg-surface-relief text-texte-doux">
                    <UtensilsCrossed className="size-7" aria-hidden />
                  </span>
                )}
                <span className="flex w-full flex-1 items-center justify-center px-1 py-2 text-center text-xs leading-tight">
                  <span className="line-clamp-2 min-w-0 break-words">{categorie.nom}</span>
                </span>
                {categorie.fermee ? <VoileBientot taille="petite" /> : null}
              </>
            ) : categorie.fermee ? (
              <span className="flex flex-col leading-tight opacity-60">
                {categorie.nom}
                <span className="text-xs font-normal">{BIENTOT}</span>
              </span>
            ) : (
              categorie.nom
            )}
          </button>
        );
      })}
    </DefilementHorizontal>
  );
}

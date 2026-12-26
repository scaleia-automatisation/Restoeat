import { Clock } from "lucide-react";
import { cn } from "@/lib/cn";
import { TEXTES } from "@/lib/langues/textes";
import { TexteBientot } from "./texte-bientot";

export const BIENTOT = TEXTES.fr.bientot;

/**
 * Voile pêche posé sur une catégorie fermée, un produit ou un article en rupture (R6.4, R6.7).
 * Le parent est en position « relative » ; ce qui est dessous reste lisible.
 */
export function VoileBientot({
  place = "centre",
  taille = "normale",
  className,
}: {
  /** « droite » laisse lire le nom écrit à gauche ; « haut » : à droite du titre, puis suit le défilement de la liste. */
  place?: "centre" | "droite" | "haut";
  taille?: "petite" | "normale" | "grande";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "pointer-events-none absolute -inset-px z-[1] flex rounded-[inherit] p-2",
        // Le voile est plus dense sur l'image et plus léger sur le nom, qui reste lisible.
        place === "centre" &&
          "justify-center bg-linear-to-b from-voile/80 via-voile/75 via-65% to-voile/40",
        // Sur une petite vignette, l'étiquette reste sur l'image et laisse lire le nom dessous.
        place === "centre" && (taille === "petite" ? "items-start px-1 pt-7" : "items-center"),
        place === "droite" && "items-center justify-end bg-linear-to-r from-voile/50 to-voile/85",
        place === "haut" && "items-start justify-end bg-voile/65 p-4",
        className,
      )}
    >
      <span
        className={cn(
          "inline-flex items-center bg-surface font-semibold leading-tight text-texte shadow-sm ring-1 ring-marque/15",
          place === "haut" && "sticky top-24",
          // Une seule ligne si la vignette est assez large, sinon deux lignes égales.
          taille === "petite"
            ? "text-balance rounded-xl px-2 py-1 text-center text-[0.6875rem]"
            : "whitespace-nowrap rounded-full",
          taille === "normale" && "gap-1.5 px-3 py-1.5 text-xs",
          taille === "grande" && "gap-2 px-4 py-2 text-base",
        )}
      >
        {/* Une petite vignette n'a la place que pour le texte. */}
        {taille === "petite" ? null : (
          <Clock
            className={cn("shrink-0 text-marque", taille === "grande" ? "size-5" : "size-3.5")}
            aria-hidden
          />
        )}
        <TexteBientot />
      </span>
    </span>
  );
}

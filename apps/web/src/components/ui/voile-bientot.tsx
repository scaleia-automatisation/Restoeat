import { cn } from "@/lib/cn";

export const BIENTOT = "Bientôt de retour";

/**
 * Voile transparent posé sur une catégorie fermée, un produit ou un article en rupture (R6.4, R6.7).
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
        "pointer-events-none absolute inset-0 z-[1] flex rounded-[inherit] bg-surface/65 p-2",
        place === "centre" && "justify-center",
        // Sur une petite vignette, le texte couvre l'image et laisse lire le nom dessous.
        place === "centre" && (taille === "petite" ? "items-start pt-4" : "items-center"),
        place === "droite" && "items-center justify-end",
        place === "haut" && "items-start justify-end p-4",
        className,
      )}
    >
      <span
        className={cn(
          "rounded-full bg-texte text-center font-bold leading-tight text-surface shadow-md",
          place === "haut" && "sticky top-24",
          taille === "petite" && "px-2 py-1 text-xs",
          taille === "normale" && "px-3 py-1.5 text-sm",
          taille === "grande" && "px-5 py-2.5 text-lg",
        )}
      >
        {BIENTOT}
      </span>
    </span>
  );
}

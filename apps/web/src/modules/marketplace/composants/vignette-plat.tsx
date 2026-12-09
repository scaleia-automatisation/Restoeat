import { UtensilsCrossed } from "lucide-react";
import { cn } from "@/lib/cn";

/** Vignette carrée d'un plat (panier, récapitulatif) ; pictogramme si le plat n'a pas d'image. */
export function VignettePlat({
  url,
  className,
}: {
  url: string | null | undefined;
  className?: string;
}) {
  if (!url) {
    return (
      <span
        aria-hidden
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-lg bg-surface-relief text-texte-doux",
          className,
        )}
      >
        <UtensilsCrossed className="size-1/2" />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- image publique du stockage Supabase
    <img
      src={url}
      alt=""
      loading="lazy"
      className={cn("shrink-0 rounded-lg object-cover", className)}
    />
  );
}

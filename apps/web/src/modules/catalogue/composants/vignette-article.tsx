import { UtensilsCrossed } from "lucide-react";
import { cn } from "@/lib/cn";

/** Photo d'un article, ou une icône s'il n'en a pas. */
export function VignetteArticle({
  image,
  className,
}: {
  image: string | null;
  className?: string;
}) {
  const classes = cn("shrink-0 bg-surface-relief", className);
  return image ? (
    // eslint-disable-next-line @next/next/no-img-element -- image publique du stockage Supabase
    <img src={image} alt="" loading="lazy" className={cn(classes, "object-cover")} />
  ) : (
    <span className={cn(classes, "flex items-center justify-center text-texte-doux")}>
      <UtensilsCrossed className="size-1/2 max-h-10" aria-hidden />
    </span>
  );
}

import { cn } from "@/lib/cn";
import { urlImage } from "@/modules/catalogue/requetes";

/** Image publique du stockage (logo, couverture, photo de produit) ; rien si pas d'image. */
export function ImagePublique({
  chemin,
  alt = "",
  className,
  prioritaire = false,
}: {
  chemin: string | null;
  alt?: string;
  className?: string;
  /** Image visible dès l'ouverture : chargée tout de suite plutôt qu'au défilement. */
  prioritaire?: boolean;
}) {
  const url = urlImage(chemin);
  if (!url) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- image publique du stockage Supabase
    <img
      src={url}
      alt={alt}
      loading={prioritaire ? "eager" : "lazy"}
      className={cn("object-cover", className)}
    />
  );
}

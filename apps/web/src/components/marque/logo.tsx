import Image from "next/image";
import { cn } from "@/lib/cn";

/**
 * Logo Eatresto (fichiers dans public/marque).
 * - « horizontal » : toque + cloche à gauche du mot (non utilisé dans les pages aujourd'hui) ;
 * - « empile » : logo complet (symbole au-dessus du mot), partout : en-têtes, pied de page,
 *   connexion et accueil (en petit).
 * Une variante pour fond sombre existe (fichiers « -sombre.png ») : à brancher quand les
 * jetons du mode sombre s'appliqueront réellement (aujourd'hui, :root les écrase).
 */
const VARIANTES = {
  horizontal: { fichier: "logo-eatresto-horizontal", largeur: 767, hauteur: 128 },
  empile: { fichier: "logo-eatresto", largeur: 714, hauteur: 480 },
  /** Logo complet pour fond sombre (pied de page). */
  "empile-sombre": { fichier: "logo-eatresto-sombre", largeur: 739, hauteur: 480 },
} as const;

export function Logo({
  variante = "horizontal",
  className,
  prioritaire = false,
}: {
  variante?: keyof typeof VARIANTES;
  /** Fixe la hauteur (ex. « h-8 ») : la largeur suit les proportions. */
  className?: string;
  /** Logo visible dès l'ouverture de la page : chargé sans attendre. */
  prioritaire?: boolean;
}) {
  const { fichier, largeur, hauteur } = VARIANTES[variante];
  return (
    <Image
      src={`/marque/${fichier}.png`}
      alt="Eatresto"
      width={largeur}
      height={hauteur}
      loading={prioritaire ? "eager" : "lazy"}
      className={cn("w-auto", className)}
    />
  );
}

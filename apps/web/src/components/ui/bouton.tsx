import { forwardRef, type ButtonHTMLAttributes } from "react";
import { LoaderCircle } from "lucide-react";
import { cn } from "@/lib/cn";

const variantes = {
  principal: "bg-marque text-sur-marque hover:bg-marque-survol shadow-sm",
  secondaire: "bg-surface text-texte border border-bordure hover:bg-surface-relief",
  fantome: "text-texte hover:bg-surface-relief",
  danger: "bg-danger text-sur-marque hover:opacity-90 shadow-sm",
} as const;

const tailles = {
  petite: "h-9 px-3 text-sm gap-1.5",
  normale: "h-11 px-4 text-sm gap-2",
  // Taille tactile pour la caisse et les écrans de cuisine.
  grande: "h-14 px-6 text-base gap-2.5",
} as const;

export interface BoutonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variante?: keyof typeof variantes;
  taille?: keyof typeof tailles;
  /** Affiche un indicateur et bloque le bouton pendant une action. */
  enCours?: boolean;
}

export const Bouton = forwardRef<HTMLButtonElement, BoutonProps>(function Bouton(
  {
    variante = "principal",
    taille = "normale",
    enCours = false,
    className,
    children,
    disabled,
    type,
    ...props
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type ?? "button"}
      disabled={disabled || enCours}
      aria-busy={enCours || undefined}
      className={cn(
        "inline-flex select-none items-center justify-center rounded-xl font-medium transition-colors",
        "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
        "disabled:pointer-events-none disabled:opacity-50",
        variantes[variante],
        tailles[taille],
        className,
      )}
      {...props}
    >
      {enCours ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
});

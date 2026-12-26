import localFont from "next/font/local";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/cn";
import { useTextes } from "@/lib/langues/contexte";

/** Figtree (licence OFL, dans le même dossier) : la police de la borne, servie par l'application. */
const police = localFont({
  src: "../polices/figtree.woff2",
  weight: "300 900",
  display: "swap",
});

/**
 * Une seule maquette pour tous les écrans (R17.23) : la borne mesure 30 unités de large, et l'unité
 * grandit avec elle. Une borne de 32 pouces, une tablette et un ordinateur montrent donc les mêmes
 * proportions, au lieu de petits blocs perdus sur un grand écran.
 */
const UNITE = "html{font-size:clamp(14px,calc(min(100vw,56.25dvh) / 30),44px)}";

/**
 * La borne est toujours en portrait : tout l'écran quand il est vertical, sinon une colonne 9:16
 * centrée. Les fenêtres de composition la remplissent aussi (variables --borne-*).
 */
export function CadreBorne({ children }: { children: ReactNode }) {
  return (
    <div
      className={cn(
        police.className,
        "flex h-dvh justify-center bg-surface-relief text-texte [--borne-arrondi:0px] [--borne-hauteur:100dvh] [--borne-largeur:100vw] landscape:[--borne-largeur:min(100vw,max(56.25dvh,22rem))]",
      )}
    >
      <style>{UNITE}</style>
      <div className="@container relative h-dvh w-[var(--borne-largeur)] overflow-hidden bg-surface">
        {children}
      </div>
    </div>
  );
}

/** Marge latérale commune à tous les écrans. */
export const MARGE = "px-7";

const variantes = {
  principal: "bg-marque text-sur-marque active:bg-marque-survol",
  doux: "bg-surface-relief text-texte active:bg-bordure",
} as const;

/** Bouton de la borne : en pilule, toujours à la même hauteur. */
export function BoutonBorne({
  variante = "principal",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: keyof typeof variantes }) {
  return (
    <button
      type="button"
      className={cn(
        "flex h-[4.5rem] w-full select-none items-center justify-center gap-3 rounded-full px-8 text-xl font-semibold transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40",
        "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
        variantes[variante],
        className,
      )}
      {...props}
    />
  );
}

/** Lien discret sous le bouton principal. */
export function LienBorne({ className, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cn(
        "min-h-12 rounded-full px-5 text-lg text-texte-doux transition active:text-texte focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
        className,
      )}
      {...props}
    />
  );
}

/** Petit bouton du haut de l'écran : « Retour », « Quitter ». */
export function BoutonHaut({ className, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-12 items-center gap-2 rounded-full bg-surface-relief px-5 text-base font-semibold transition active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
        className,
      )}
      {...props}
    />
  );
}

/** Un écran du parcours : retour et titre en haut, contenu qui défile, actions fixes en bas. */
export function EcranBorne({
  titre,
  onRetour,
  pied,
  centre = false,
  children,
}: {
  titre: string;
  onRetour: () => void;
  pied?: ReactNode;
  /** Peu de contenu : centré en hauteur. */
  centre?: boolean;
  children: ReactNode;
}) {
  const t = useTextes();
  return (
    <div className="flex h-full flex-col">
      <header className={cn(MARGE, "pt-7")}>
        <BoutonHaut onClick={onRetour}>
          <ArrowLeft className="size-5" aria-hidden />
          {t.retour}
        </BoutonHaut>
        <h1 className="mt-7 text-4xl font-bold tracking-tight">{titre}</h1>
      </header>
      <main className={cn(MARGE, "flex min-h-0 flex-1 flex-col overflow-y-auto py-6")}>
        <div className={cn("w-full", centre && "my-auto")}>{children}</div>
      </main>
      {pied ? (
        <footer className={cn(MARGE, "pt-3 pb-[max(1.75rem,env(safe-area-inset-bottom))]")}>
          {pied}
        </footer>
      ) : null}
    </div>
  );
}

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
        "flex h-dvh justify-center bg-bordure text-texte [--borne-arrondi:0px] [--borne-hauteur:100dvh] [--borne-largeur:100vw] landscape:[--borne-largeur:min(100vw,max(56.25dvh,22rem))]",
      )}
    >
      <style>{UNITE}</style>
      <div className="@container relative h-dvh w-[var(--borne-largeur)] overflow-hidden bg-surface-relief">
        {children}
      </div>
    </div>
  );
}

/** Marge latérale commune à tous les écrans. */
export const MARGE = "px-7";

/** Carte blanche au contour net, posée sur le fond gris : produits, lignes du panier, choix. */
export const CARTE =
  "rounded-[1.75rem] border-2 border-bordure bg-surface shadow-[0_0.75rem_1.5rem_-1rem_rgb(60_35_20/0.25)]";

/** Bandeau du bas, avec le bouton principal. */
export const PIED =
  "rounded-t-[2rem] bg-surface pt-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-0.75rem_2rem_-1rem_rgb(60_35_20/0.25)]";

const variantes = {
  principal: "bg-marque text-sur-marque active:bg-marque-survol",
  doux: "border-2 border-bordure bg-surface text-texte active:bg-bordure",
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
        "flex h-[4.5rem] w-full select-none items-center justify-center gap-3 rounded-full px-8 text-[1.375rem] font-extrabold transition active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40",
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
        "inline-flex h-12 items-center gap-2 rounded-full border border-bordure bg-surface px-5 text-base font-bold transition active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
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
        <h1 className="mt-7 text-4xl font-black leading-none tracking-tight">{titre}</h1>
      </header>
      <main className={cn(MARGE, "flex min-h-0 flex-1 flex-col overflow-y-auto py-6")}>
        <div className={cn("w-full", centre && "my-auto")}>{children}</div>
      </main>
      {pied ? <footer className={cn(MARGE, PIED)}>{pied}</footer> : null}
    </div>
  );
}

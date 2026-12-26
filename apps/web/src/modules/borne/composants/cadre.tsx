import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * La borne est toujours en portrait (R17.23) : tout l'écran quand il est vertical, sinon une colonne
 * 9:16 centrée. Le contenu s'adapte à la largeur de cette colonne (@container), jamais à celle de
 * l'écran ; les fenêtres de composition la remplissent aussi (variables --borne-*).
 */
export function CadreBorne({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-dvh justify-center bg-surface-relief text-texte [--borne-arrondi:0px] [--borne-hauteur:100dvh] [--borne-largeur:100vw] landscape:[--borne-largeur:min(100vw,max(56.25dvh,24rem))]">
      <div className="@container relative h-dvh w-[var(--borne-largeur)] overflow-hidden bg-fond shadow-2xl">
        {children}
      </div>
    </div>
  );
}

/** Un écran du parcours : retour et titre en haut, contenu qui défile, actions fixes en bas. */
export function EcranBorne({
  titre,
  sousTitre,
  onRetour,
  pied,
  centre = false,
  children,
}: {
  titre: string;
  sousTitre?: string;
  onRetour: () => void;
  pied?: ReactNode;
  /** Peu de contenu : centré en hauteur. */
  centre?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex h-full flex-col">
      <header className="px-5 pt-5 @min-[40rem]:px-10 @min-[40rem]:pt-10">
        <button
          type="button"
          onClick={onRetour}
          className="inline-flex h-12 items-center gap-2 rounded-full bg-surface-relief px-5 font-semibold transition active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
        >
          <ArrowLeft className="size-5" aria-hidden />
          Retour
        </button>
        <h1 className="mt-5 text-3xl font-extrabold tracking-tight @min-[40rem]:text-5xl">
          {titre}
        </h1>
        {sousTitre ? (
          <p className="mt-2 text-lg text-texte-doux @min-[40rem]:text-2xl">{sousTitre}</p>
        ) : null}
      </header>
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-6 @min-[40rem]:px-10">
        <div className={cn("w-full", centre && "my-auto")}>{children}</div>
      </main>
      {pied ? (
        <footer className="border-t border-bordure bg-surface px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] @min-[40rem]:px-10 @min-[40rem]:py-6">
          {pied}
        </footer>
      ) : null}
    </div>
  );
}

export const CLASSE_GRAND_BOUTON =
  "h-16 w-full rounded-2xl text-lg font-bold @min-[40rem]:h-20 @min-[40rem]:text-2xl";

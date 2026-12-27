"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { useTextes } from "@/lib/langues/contexte";

export interface ModaleProps {
  ouverte: boolean;
  titre: string;
  /** Reste visible sous le titre pendant que le contenu défile. */
  sousTitre?: ReactNode;
  /** À droite du titre, avant la croix. */
  complement?: ReactNode;
  onFermer: () => void;
  children: ReactNode;
  actions?: ReactNode;
  /**
   * « borne » : plein écran sur téléphone, très grande fenêtre ailleurs. L'en-tête et les actions
   * restent en place, seul le contenu défile. Dans le parcours de la borne, elle remplit la
   * colonne portrait (variables --borne-*).
   */
  taille?: "normale" | "borne";
  /** Borne du restaurant : ni filets ni bordures, de grands espaces blancs. */
  epure?: boolean;
}

/** Fenêtre modale accessible, basée sur l'élément natif <dialog>. */
export function Modale({
  ouverte,
  titre,
  sousTitre,
  complement,
  onFermer,
  children,
  actions,
  taille = "normale",
  epure = false,
}: ModaleProps) {
  const t = useTextes();
  const ref = useRef<HTMLDialogElement>(null);
  // Deux fenêtres peuvent être ouvertes en même temps : chacune a son propre titre.
  const idTitre = useId();

  useEffect(() => {
    const dialogue = ref.current;
    if (!dialogue) return;
    if (ouverte && !dialogue.open) dialogue.showModal();
    if (!ouverte && dialogue.open) dialogue.close();
  }, [ouverte]);

  const borne = taille === "borne";

  return (
    <dialog
      ref={ref}
      onClose={onFermer}
      aria-labelledby={idTitre}
      className={cn(
        "m-auto bg-surface p-0 text-texte shadow-2xl backdrop:bg-black/50",
        borne
          ? "h-dvh max-h-none w-full max-w-none flex-col open:flex sm:h-[var(--borne-hauteur,min(56rem,calc(100dvh-2rem)))] sm:w-[var(--borne-largeur,min(64rem,calc(100%-2rem)))] sm:rounded-[var(--borne-arrondi,1.5rem)] sm:border sm:border-bordure"
          : "w-[min(32rem,calc(var(--borne-largeur,100%)-2rem))] rounded-2xl border border-bordure",
        epure && (borne ? "bg-surface-relief sm:border-0" : "rounded-[2rem] border-0"),
      )}
    >
      <div className={cn("border-b border-bordure px-5 py-4", epure && "border-b-0 px-7 pt-7")}>
        <div
          className={cn(
            "flex justify-between gap-3 sm:gap-4",
            complement ? "items-center" : "items-start",
          )}
        >
          <h2
            id={idTitre}
            className={cn(
              "min-w-0 flex-1 break-words text-lg font-semibold",
              epure && "text-[2rem] font-black leading-tight tracking-tight",
            )}
          >
            {titre}
          </h2>
          {complement}
          <button
            type="button"
            onClick={onFermer}
            className={cn(
              "rounded-lg p-1 text-texte-doux hover:bg-surface-relief focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
              epure &&
                "flex size-12 shrink-0 items-center justify-center rounded-full border border-bordure bg-surface text-texte",
            )}
            aria-label={t.fermer}
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        {sousTitre}
      </div>
      <div
        className={cn(
          "@container px-5 py-4",
          borne && "min-h-0 flex-1 overflow-y-auto",
          epure && "px-7",
        )}
      >
        {children}
      </div>
      {actions ? (
        <div
          className={cn(
            "flex justify-end gap-2 border-t border-bordure px-5 py-4",
            epure && "border-t-0 px-7 pb-7",
            epure &&
              borne &&
              "rounded-t-[2rem] bg-surface pb-6 pt-5 shadow-[0_-0.75rem_2rem_-1rem_rgb(60_35_20/0.25)]",
          )}
        >
          {actions}
        </div>
      ) : null}
    </dialog>
  );
}

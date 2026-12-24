"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export interface ModaleProps {
  ouverte: boolean;
  titre: string;
  onFermer: () => void;
  children: ReactNode;
  actions?: ReactNode;
}

/** Fenêtre modale accessible, basée sur l'élément natif <dialog>. */
export function Modale({ ouverte, titre, onFermer, children, actions }: ModaleProps) {
  const ref = useRef<HTMLDialogElement>(null);
  // Un titre par fenêtre : une page peut en contenir plusieurs.
  const idTitre = useId();

  useEffect(() => {
    const dialogue = ref.current;
    if (!dialogue) return;
    if (ouverte && !dialogue.open) dialogue.showModal();
    if (!ouverte && dialogue.open) dialogue.close();
  }, [ouverte]);

  return (
    <dialog
      ref={ref}
      onClose={onFermer}
      aria-labelledby={idTitre}
      className="m-auto w-[min(32rem,calc(100%-2rem))] rounded-2xl border border-bordure bg-surface p-0 text-texte shadow-2xl backdrop:bg-black/50"
    >
      <div className="flex items-start justify-between gap-4 border-b border-bordure px-5 py-4">
        <h2 id={idTitre} className="text-lg font-semibold">
          {titre}
        </h2>
        <button
          type="button"
          onClick={onFermer}
          className="rounded-lg p-1 text-texte-doux hover:bg-surface-relief focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
          aria-label="Fermer"
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>
      <div className="px-5 py-4">{children}</div>
      {actions ? (
        <div className="flex justify-end gap-2 border-t border-bordure px-5 py-4">{actions}</div>
      ) : null}
    </dialog>
  );
}

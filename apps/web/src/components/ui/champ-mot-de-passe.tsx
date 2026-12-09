"use client";

import { Eye, EyeOff } from "lucide-react";
import { forwardRef, useId, useState } from "react";
import { Champ, type ChampProps } from "./champ";

export interface ChampMotDePasseProps extends Omit<ChampProps, "type" | "suffixe"> {
  /** Ce que contient le champ, pour le nom du bouton : « mot de passe » (défaut) ou « code ». */
  nature?: "mot de passe" | "code";
}

/**
 * Champ de saisie masquée avec un bouton « œil » pour afficher ou masquer la saisie.
 * Le bouton est un bouton bascule accessible (aria-pressed, aria-controls) utilisable au clavier.
 */
export const ChampMotDePasse = forwardRef<HTMLInputElement, ChampMotDePasseProps>(
  function ChampMotDePasse({ nature = "mot de passe", id, ...props }, ref) {
    const idAuto = useId();
    const idChamp = id ?? idAuto;
    const [visible, setVisible] = useState(false);
    const Icone = visible ? EyeOff : Eye;
    return (
      <Champ
        ref={ref}
        id={idChamp}
        {...props}
        type={visible ? "text" : "password"}
        suffixe={
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={`${visible ? "Masquer" : "Afficher"} le ${nature}`}
            aria-pressed={visible}
            aria-controls={idChamp}
            title={`${visible ? "Masquer" : "Afficher"} le ${nature}`}
            className="flex size-9 items-center justify-center rounded-lg text-texte-doux transition-colors hover:bg-surface-relief hover:text-texte focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
          >
            <Icone aria-hidden="true" className="size-5" />
          </button>
        }
      />
    );
  },
);

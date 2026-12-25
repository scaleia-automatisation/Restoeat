"use client";

import { useState } from "react";
import { Check, Percent, X } from "lucide-react";
import type { Devise } from "@restoeat/shared";
import { Bouton, Modale } from "@/components/ui";
import type { EmployeRemise } from "../actions";
import type { ReglagesRemise } from "../requetes";
import { ChoixDeRemise, type RemiseChoisie } from "./choix-remise";

/** Panier de la caisse : bouton « Remise », ou la remise choisie avec une croix pour l'enlever. */
export function RemisePanier({
  reglages,
  devise,
  produits,
  remise,
  chargerEmployes,
  onChanger,
}: {
  reglages: ReglagesRemise;
  devise: Devise;
  produits: number;
  remise: RemiseChoisie | null;
  chargerEmployes: () => Promise<EmployeRemise[]>;
  onChanger: (remise: RemiseChoisie | null) => void;
}) {
  const [ouverte, setOuverte] = useState(false);
  if (remise) {
    return (
      <div
        role="status"
        className="flex min-h-11 items-center gap-2 rounded-xl bg-succes-doux px-3.5 text-sm font-semibold text-succes"
      >
        <Check className="size-5 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1 break-words py-1">{remise.libelle}</span>
        <button
          type="button"
          aria-label="Retirer la remise"
          className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-lg"
          onClick={() => onChanger(null)}
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>
    );
  }
  return (
    <>
      <Bouton variante="secondaire" className="h-12 w-full" onClick={() => setOuverte(true)}>
        <Percent className="size-5" aria-hidden />
        Remise
      </Bouton>
      {ouverte ? (
        <Modale ouverte titre="Faire une remise" onFermer={() => setOuverte(false)}>
          <ChoixDeRemise
            reglages={reglages}
            devise={devise}
            produits={produits}
            chargerEmployes={chargerEmployes}
            onChoisir={(choisie) => {
              setOuverte(false);
              onChanger(choisie);
            }}
          />
        </Modale>
      ) : null}
    </>
  );
}

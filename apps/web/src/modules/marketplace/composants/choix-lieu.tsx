"use client";

import { useState } from "react";
import { Selection } from "@/components/ui";
import type { Compte, PaysPresent } from "@/modules/marketplace/lieux";

const options = (vide: string, choix: Compte[]) => [
  { valeur: "", libelle: vide },
  ...choix.map((c) => ({ valeur: c.valeur, libelle: `${c.libelle} (${c.restaurants})` })),
];

/** Pays puis ville, parmi ceux où il y a des restaurants (champs du formulaire de recherche). */
export function ChoixLieu({
  pays,
  paysChoisi = "",
  villeChoisie = "",
}: {
  pays: PaysPresent[];
  paysChoisi?: string;
  villeChoisie?: string;
}) {
  const [choisi, setChoisi] = useState(paysChoisi);
  const villes = pays.find((p) => p.valeur === choisi)?.villes ?? [];
  return (
    <div className="grid w-full grid-cols-2 gap-3 sm:w-auto sm:min-w-96">
      <Selection
        libelle="Pays"
        name="pays"
        options={options("Tous les pays", pays)}
        defaultValue={paysChoisi}
        onChange={(evenement) => setChoisi(evenement.target.value)}
      />
      <Selection
        key={choisi}
        libelle="Ville"
        name="ville"
        options={options(choisi ? "Toutes les villes" : "Pays d'abord", villes)}
        defaultValue={choisi === paysChoisi ? villeChoisie : ""}
        disabled={!choisi}
        className="disabled:opacity-60"
      />
    </div>
  );
}

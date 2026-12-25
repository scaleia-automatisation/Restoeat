"use client";

import { useState } from "react";
import { MapPin } from "lucide-react";
import type { Devise } from "@restoeat/shared";
import { Alerte, Bouton, Champ } from "@/components/ui";
import {
  chercherQuartiers,
  libellePrixLivraison,
  trierQuartiers,
  type QuartierLivre,
} from "@/modules/lieux/quartiers";

/** Au-delà, un champ de recherche évite de faire défiler la liste. */
const SEUIL_RECHERCHE = 8;

/** Étape « quartier » d'une livraison, en ligne et à la caisse : un gros bouton par quartier livré. */
export function ChoixQuartier({
  quartiers,
  devise,
  choisi,
  onChoisir,
  erreur,
}: {
  quartiers: readonly QuartierLivre[];
  devise: Devise;
  choisi: QuartierLivre | null;
  onChoisir: (quartier: QuartierLivre | null) => void;
  erreur?: string;
}) {
  const [recherche, setRecherche] = useState("");

  if (choisi) {
    return (
      <div
        role="group"
        aria-label="Quartier de livraison"
        className="flex items-center gap-3 rounded-xl border border-marque bg-marque/10 px-3 py-2"
      >
        <MapPin className="size-5 shrink-0 text-marque" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block break-words font-semibold">{choisi.nom}</span>
          <span className="block text-sm">
            Livraison : {libellePrixLivraison(choisi.prix, devise)}
          </span>
        </span>
        <Bouton
          type="button"
          variante="secondaire"
          onClick={() => {
            setRecherche("");
            onChoisir(null);
          }}
        >
          Changer
        </Bouton>
      </div>
    );
  }

  const trouves = trierQuartiers(chercherQuartiers(quartiers, recherche));
  return (
    <div role="group" aria-label="Quartier de livraison" className="flex flex-col gap-3">
      <p className="font-semibold">Dans quel quartier livrer ?</p>
      {erreur ? <Alerte ton="danger">{erreur}</Alerte> : null}
      {quartiers.length > SEUIL_RECHERCHE ? (
        <Champ
          libelle="Chercher un quartier"
          type="search"
          value={recherche}
          autoComplete="off"
          onChange={(evenement) => setRecherche(evenement.target.value)}
        />
      ) : null}
      {trouves.length > 0 ? (
        <>
          <ul className="grid max-h-80 grid-cols-2 gap-2 overflow-y-auto" aria-label="Quartiers">
            {trouves.map((quartier) => (
              <li key={quartier.id}>
                <button
                  type="button"
                  onClick={() => onChoisir(quartier)}
                  className="flex h-full min-h-16 w-full flex-col justify-center rounded-xl border border-bordure bg-surface px-3 py-2 text-left hover:border-marque focus-visible:border-marque focus-visible:outline-none"
                >
                  <span className="break-words font-semibold leading-tight">{quartier.nom}</span>
                  <span className="text-sm text-texte-doux">
                    {libellePrixLivraison(quartier.prix, devise)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <p className="text-sm text-texte-doux">
            Un quartier absent de la liste n&apos;est pas livré par ce restaurant.
          </p>
        </>
      ) : (
        <Alerte ton="alerte">
          Ce restaurant ne livre pas à « {recherche.trim()} ». Vérifiez l&apos;orthographe ou
          choisissez un autre quartier.
        </Alerte>
      )}
    </div>
  );
}

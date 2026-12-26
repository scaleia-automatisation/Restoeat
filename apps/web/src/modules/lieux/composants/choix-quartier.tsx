"use client";

import type { Devise } from "@restoeat/shared";
import { Selection } from "@/components/ui";
import {
  libellePrixLivraison,
  trierQuartiers,
  type QuartierLivre,
} from "@/modules/lieux/quartiers";

/** Étape « quartier » d'une livraison, en ligne et à la caisse : liste déroulante avec les prix. */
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
  return (
    <Selection
      libelle="Quartier de livraison"
      value={choisi?.id ?? ""}
      erreur={erreur}
      aide="Un quartier absent de la liste n'est pas livré."
      className="h-14 font-semibold"
      onChange={(evenement) =>
        onChoisir(quartiers.find(({ id }) => id === evenement.target.value) ?? null)
      }
      options={[
        { valeur: "", libelle: "Choisir le quartier" },
        ...trierQuartiers(quartiers).map((quartier) => ({
          valeur: quartier.id,
          libelle: `${quartier.nom} · ${libellePrixLivraison(quartier.prix, devise)}`,
        })),
      ]}
    />
  );
}

"use client";

import { useState } from "react";
import { Bouton } from "@/components/ui";
import type { EtatFormulaire } from "@/lib/formulaire";
import { FormulaireSimple } from "@/modules/catalogue/composants/formulaire-simple";

type Action = (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;

const MOTIF_HABITUEL = "Erreur de saisie";

/** « Modifier » et « Supprimer », toujours côte à côte ; un seul formulaire ouvert à la fois. */
export function ActionsEncaissement({
  modifier,
  supprimer,
  cle,
  moyen,
  moyenId,
  montant,
  montantSaisie,
  options,
}: {
  modifier: Action;
  supprimer: Action;
  /** Protège du double envoi (R8.7). */
  cle: string;
  moyen: string;
  moyenId: string;
  /** Montant affiché, déjà mis en forme. */
  montant: string;
  montantSaisie: string;
  options: { valeur: string; libelle: string }[];
}) {
  const [ouvert, setOuvert] = useState<"modifier" | "supprimer" | null>(null);
  const basculer = (choix: "modifier" | "supprimer") =>
    setOuvert((actuel) => (actuel === choix ? null : choix));
  const motif = {
    type: "texte",
    name: "motif",
    libelle: "Motif",
    defaut: MOTIF_HABITUEL,
  } as const;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <Bouton
          variante="secondaire"
          taille="petite"
          aria-expanded={ouvert === "modifier"}
          onClick={() => basculer("modifier")}
        >
          Modifier
        </Bouton>
        <Bouton
          variante="secondaire"
          taille="petite"
          className="text-danger"
          aria-expanded={ouvert === "supprimer"}
          onClick={() => basculer("supprimer")}
        >
          Supprimer
        </Bouton>
      </div>
      {ouvert === "modifier" ? (
        <FormulaireSimple
          action={modifier}
          nom={`Modifier l'encaissement ${moyen}`}
          libelleBouton="Enregistrer la modification"
          varianteBouton="principal"
          champs={[
            { type: "cache", name: "cle", valeur: cle },
            {
              type: "liste",
              name: "moyen",
              libelle: "Nouveau moyen",
              options,
              defaut: moyenId,
            },
            {
              type: "texte",
              name: "montant",
              libelle: "Nouveau montant",
              inputMode: "decimal",
              defaut: montantSaisie,
            },
            motif,
          ]}
        />
      ) : null}
      {ouvert === "supprimer" ? (
        <div className="flex flex-col gap-3">
          <p className="text-texte-doux">{montant} reviendront dans le reste à payer.</p>
          <FormulaireSimple
            action={supprimer}
            nom={`Supprimer l'encaissement ${moyen}`}
            libelleBouton="Confirmer la suppression"
            varianteBouton="principal"
            champs={[motif]}
          />
        </div>
      ) : null}
    </div>
  );
}

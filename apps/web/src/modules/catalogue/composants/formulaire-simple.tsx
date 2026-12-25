"use client";

import { useActionState } from "react";
import type { Devise } from "@restoeat/shared";
import {
  Bouton,
  Champ,
  ChampCouleur,
  ChampMontant,
  ChampMotDePasse,
  Selection,
} from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";
import { CaseACocher } from "./case-a-cocher";

export type ChampSimple =
  | {
      type: "texte";
      name: string;
      libelle: string;
      aide?: string;
      /** Aide sur la ligne du libellé : le champ s'élargit pour qu'elle tienne. */
      aideACote?: boolean;
      inputMode?: "numeric" | "decimal";
      /** Champ de prix dans cette devise : les centimes se complètent seuls. */
      montant?: Devise;
      defaut?: string;
      autoComplete?: string;
      /** Saisie masquée (code employé) : jamais réaffichée après une erreur. */
      secret?: boolean;
    }
  | {
      type: "liste";
      name: string;
      libelle: string;
      options: { valeur: string; libelle: string }[];
      defaut?: string;
    }
  | { type: "couleur"; name: string; libelle: string; aide?: string; defaut?: string }
  | { type: "case"; name: string; libelle: string; defaut?: boolean }
  | { type: "cache"; name: string; valeur: string };

/** Petit formulaire d'ajout sur une ligne (étape, choix, variante, ingrédient, modèle). */
export function FormulaireSimple({
  action: actionServeur,
  champs,
  libelleBouton,
  varianteBouton = "secondaire",
  nom,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  champs: ChampSimple[];
  libelleBouton: string;
  varianteBouton?: "principal" | "secondaire";
  /** Nom accessible du formulaire. */
  nom: string;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  const saisies = etat && !etat.ok ? etat.valeurs : undefined;
  return (
    <form
      action={action}
      className="flex flex-col gap-3"
      noValidate
      aria-label={nom}
      key={etat ? JSON.stringify(etat) : "initial"}
    >
      <RetourFormulaire etat={etat} />
      <div className="flex flex-wrap items-end gap-3">
        {champs.map((champ) => {
          if (champ.type === "cache") {
            return <input key={champ.name} type="hidden" name={champ.name} value={champ.valeur} />;
          }
          if (champ.type === "case") {
            return (
              <div key={champ.name} className="pb-3">
                <CaseACocher
                  libelle={champ.libelle}
                  name={champ.name}
                  defaultChecked={
                    // Une case non suivie par l'action garde sa valeur par défaut.
                    saisies && champ.name in saisies ? saisies[champ.name] === "on" : champ.defaut
                  }
                />
              </div>
            );
          }
          if (champ.type === "couleur") {
            return (
              <div key={champ.name} className="w-full">
                <ChampCouleur
                  libelle={champ.libelle}
                  name={champ.name}
                  aide={champ.aide}
                  defaultValue={saisies?.[champ.name] ?? champ.defaut}
                  erreur={erreurChamp(etat, champ.name)}
                />
              </div>
            );
          }
          if (champ.type === "liste") {
            return (
              <div key={champ.name} className="min-w-40">
                <Selection
                  libelle={champ.libelle}
                  name={champ.name}
                  options={champ.options}
                  defaultValue={saisies?.[champ.name] ?? champ.defaut}
                  erreur={erreurChamp(etat, champ.name)}
                />
              </div>
            );
          }
          return (
            <div
              key={champ.name}
              className={
                champ.aideACote
                  ? "min-w-full flex-1 sm:min-w-88"
                  : champ.inputMode || champ.montant
                    ? "w-32"
                    : "min-w-40 flex-1"
              }
            >
              {champ.secret ? (
                <ChampMotDePasse
                  nature="code"
                  libelle={champ.libelle}
                  name={champ.name}
                  inputMode={champ.inputMode}
                  aide={champ.aide}
                  // « off » est ignoré : le navigateur remplirait l'e-mail et le mot de passe du compte.
                  autoComplete="one-time-code"
                  erreur={erreurChamp(etat, champ.name)}
                />
              ) : champ.montant ? (
                <ChampMontant
                  libelle={champ.libelle}
                  name={champ.name}
                  devise={champ.montant}
                  aide={champ.aide}
                  defaultValue={saisies?.[champ.name] ?? champ.defaut}
                  erreur={erreurChamp(etat, champ.name)}
                />
              ) : (
                <Champ
                  libelle={champ.libelle}
                  name={champ.name}
                  inputMode={champ.inputMode}
                  autoComplete={champ.autoComplete}
                  aide={champ.aide}
                  aideACote={champ.aideACote}
                  defaultValue={saisies?.[champ.name] ?? champ.defaut}
                  erreur={erreurChamp(etat, champ.name)}
                />
              )}
            </div>
          );
        })}
        <div className="pb-0.5">
          <Bouton type="submit" variante={varianteBouton} enCours={enCours}>
            {libelleBouton}
          </Bouton>
        </div>
      </div>
    </form>
  );
}

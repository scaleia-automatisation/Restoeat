"use client";

import { useState } from "react";
import {
  StatutEnregistrement,
  useEnregistrementAuto,
} from "@/components/formulaire/enregistrement-auto";
import type { EtatFormulaire } from "@/lib/formulaire";
import { ChampsSimples, type ChampSimple } from "./formulaire-simple";

/** Valeurs de départ, au format attendu par `ChampsSimples`. */
function valeursDepart(champs: ChampSimple[]): Record<string, string> {
  const valeurs: Record<string, string> = {};
  for (const champ of champs) {
    if (champ.type === "case") valeurs[champ.name] = champ.defaut ? "on" : "off";
    else if (champ.type !== "cache" && champ.defaut !== undefined)
      valeurs[champ.name] = champ.defaut;
  }
  return valeurs;
}

/**
 * Petit formulaire de réglages sans bouton : tout changement s'enregistre seul. À réserver aux
 * réglages existants ; pour ajouter un élément, `FormulaireSimple` garde son bouton.
 */
export function FormulaireAuto({
  action,
  champs,
  nom,
  discret,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  champs: ChampSimple[];
  /** Nom accessible du formulaire. */
  nom: string;
  /** Dans une liste : le retour ne s'affiche qu'après un changement. */
  discret?: boolean;
}) {
  const { proprietes, planifier, ...enregistrement } = useEnregistrementAuto(action);
  const [depart] = useState(() => valeursDepart(champs));
  return (
    <form {...proprietes} className="flex flex-wrap items-end gap-3" aria-label={nom}>
      <ChampsSimples
        champs={champs}
        etat={enregistrement.etat}
        saisies={depart}
        onChangerCouleur={planifier}
      />
      <StatutEnregistrement {...enregistrement} discret={discret} className="pb-3" />
    </form>
  );
}

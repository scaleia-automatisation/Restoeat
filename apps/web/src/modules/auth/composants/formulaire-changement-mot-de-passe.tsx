"use client";

import { useActionState } from "react";
import { Bouton, Champ } from "@/components/ui";
import { changerMotDePasse } from "../actions";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";

export function FormulaireChangementMotDePasse() {
  const [etat, action, enCours] = useActionState(changerMotDePasse, null);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      <Champ
        libelle="Mot de passe actuel"
        name="motDePasseActuel"
        type="password"
        autoComplete="current-password"
        erreur={erreurChamp(etat, "motDePasseActuel")}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ
          libelle="Nouveau mot de passe"
          name="motDePasse"
          type="password"
          autoComplete="new-password"
          erreur={erreurChamp(etat, "motDePasse")}
        />
        <Champ
          libelle="Confirmer"
          name="confirmation"
          type="password"
          autoComplete="new-password"
          erreur={erreurChamp(etat, "confirmation")}
        />
      </div>
      <div>
        <Bouton type="submit" variante="secondaire" enCours={enCours}>
          Changer le mot de passe
        </Bouton>
      </div>
    </form>
  );
}

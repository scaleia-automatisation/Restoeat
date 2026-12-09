"use client";

import { useActionState } from "react";
import { Bouton, ChampMotDePasse } from "@/components/ui";
import { changerMotDePasse } from "../actions";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";

export function FormulaireChangementMotDePasse() {
  const [etat, action, enCours] = useActionState(changerMotDePasse, null);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      <ChampMotDePasse
        libelle="Mot de passe actuel"
        name="motDePasseActuel"
        autoComplete="current-password"
        erreur={erreurChamp(etat, "motDePasseActuel")}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <ChampMotDePasse
          libelle="Nouveau mot de passe"
          name="motDePasse"
          autoComplete="new-password"
          erreur={erreurChamp(etat, "motDePasse")}
        />
        <ChampMotDePasse
          libelle="Confirmer"
          name="confirmation"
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

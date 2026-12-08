"use client";

import { useActionState } from "react";
import { Bouton, Champ } from "@/components/ui";
import { definirNouveauMotDePasse } from "../actions";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";

export function FormulaireNouveauMotDePasse() {
  const [etat, action, enCours] = useActionState(definirNouveauMotDePasse, null);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      <Champ
        libelle="Nouveau mot de passe"
        name="motDePasse"
        type="password"
        autoComplete="new-password"
        required
        aide="Au moins 10 caractères, avec des lettres et des chiffres."
        erreur={erreurChamp(etat, "motDePasse")}
      />
      <Champ
        libelle="Confirmer le mot de passe"
        name="confirmation"
        type="password"
        autoComplete="new-password"
        required
        erreur={erreurChamp(etat, "confirmation")}
      />
      <Bouton type="submit" taille="grande" enCours={enCours}>
        Enregistrer le mot de passe
      </Bouton>
    </form>
  );
}

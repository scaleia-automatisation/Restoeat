"use client";

import { useActionState } from "react";
import { Bouton, ChampMotDePasse } from "@/components/ui";
import { choisirMotDePasse } from "../inscription";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";

/** Étape 3 de l'inscription : le client choisit son mot de passe, puis arrive connecté. */
export function FormulaireChoixMotDePasse({ suivant }: { suivant: string }) {
  const [etat, action, enCours] = useActionState(choisirMotDePasse, null);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      <input type="hidden" name="suivant" value={suivant} />
      <ChampMotDePasse
        libelle="Mot de passe"
        name="motDePasse"
        autoComplete="new-password"
        required
        autoFocus
        aide="Au moins 10 caractères, avec des lettres et des chiffres."
        erreur={erreurChamp(etat, "motDePasse")}
      />
      <ChampMotDePasse
        libelle="Confirmer le mot de passe"
        name="confirmation"
        autoComplete="new-password"
        required
        erreur={erreurChamp(etat, "confirmation")}
      />
      <Bouton type="submit" taille="grande" enCours={enCours}>
        Valider mon mot de passe
      </Bouton>
    </form>
  );
}

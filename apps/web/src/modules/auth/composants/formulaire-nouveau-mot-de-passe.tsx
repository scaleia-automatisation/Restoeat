"use client";

import { useActionState } from "react";
import { Bouton, ChampMotDePasse } from "@/components/ui";
import { definirNouveauMotDePasse } from "../actions";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";

export function FormulaireNouveauMotDePasse({ suivant }: { suivant?: string }) {
  const [etat, action, enCours] = useActionState(definirNouveauMotDePasse, null);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      {suivant ? <input type="hidden" name="suivant" value={suivant} /> : null}
      <ChampMotDePasse
        libelle="Nouveau mot de passe"
        name="motDePasse"
        autoComplete="new-password"
        required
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
        Enregistrer le mot de passe
      </Bouton>
    </form>
  );
}

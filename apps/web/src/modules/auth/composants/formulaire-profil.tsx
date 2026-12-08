"use client";

import { useActionState } from "react";
import { Bouton, Champ } from "@/components/ui";
import { modifierProfil } from "../actions";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";

export function FormulaireProfil({
  initial,
}: {
  initial: { prenom: string; nom: string; telephone: string };
}) {
  const [etat, action, enCours] = useActionState(modifierProfil, null);
  const valeurs = etat?.valeurs ?? initial;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ
          libelle="Prénom"
          name="prenom"
          autoComplete="given-name"
          defaultValue={valeurs.prenom}
          erreur={erreurChamp(etat, "prenom")}
        />
        <Champ
          libelle="Nom"
          name="nom"
          autoComplete="family-name"
          defaultValue={valeurs.nom}
          erreur={erreurChamp(etat, "nom")}
        />
      </div>
      <Champ
        libelle="Téléphone"
        name="telephone"
        type="tel"
        autoComplete="tel"
        defaultValue={valeurs.telephone}
        erreur={erreurChamp(etat, "telephone")}
      />
      <div>
        <Bouton type="submit" enCours={enCours}>
          Enregistrer
        </Bouton>
      </div>
    </form>
  );
}

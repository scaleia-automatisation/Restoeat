"use client";

import { useActionState } from "react";
import { Alerte, Bouton, Champ } from "@/components/ui";
import { sInscrire } from "../actions";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";

export function FormulaireInscription() {
  const [etat, action, enCours] = useActionState(sInscrire, null);
  if (etat?.ok) return <Alerte ton="succes">{etat.message}</Alerte>;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ
          libelle="Prénom"
          name="prenom"
          autoComplete="given-name"
          required
          defaultValue={etat?.valeurs?.prenom}
          erreur={erreurChamp(etat, "prenom")}
        />
        <Champ
          libelle="Nom"
          name="nom"
          autoComplete="family-name"
          required
          defaultValue={etat?.valeurs?.nom}
          erreur={erreurChamp(etat, "nom")}
        />
      </div>
      <Champ
        libelle="E-mail"
        name="email"
        type="email"
        autoComplete="email"
        required
        defaultValue={etat?.valeurs?.email}
        erreur={erreurChamp(etat, "email")}
      />
      <Champ
        libelle="Mot de passe"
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
        Créer mon compte
      </Bouton>
    </form>
  );
}

"use client";

import { useActionState } from "react";
import { Bouton, Champ, ChampMotDePasse, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";
import type { OptionRole } from "./formulaire-invitation";

export function FormulaireCompteIdentifiant({
  action: actionServeur,
  roles,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  roles: OptionRole[];
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  const valeurs = etat?.ok ? {} : (etat?.valeurs ?? {});
  return (
    <form
      action={action}
      className="flex flex-col gap-4"
      noValidate
      aria-label="Créer un compte sans e-mail"
      key={etat?.ok ? "ok" : "saisie"}
    >
      <RetourFormulaire etat={etat} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ
          libelle="Prénom"
          name="prenom"
          defaultValue={valeurs.prenom}
          erreur={erreurChamp(etat, "prenom")}
        />
        <Champ
          libelle="Nom (facultatif)"
          name="nom"
          defaultValue={valeurs.nom}
          erreur={erreurChamp(etat, "nom")}
        />
        <Champ
          libelle="Identifiant de connexion"
          name="identifiant"
          autoComplete="off"
          aide="Exemple : fatou.caisse"
          defaultValue={valeurs.identifiant}
          erreur={erreurChamp(etat, "identifiant")}
        />
        <ChampMotDePasse
          libelle="Mot de passe"
          name="motDePasse"
          autoComplete="new-password"
          aide="Au moins 10 caractères, avec des lettres et des chiffres."
          erreur={erreurChamp(etat, "motDePasse")}
        />
        <Champ
          libelle="Code employé (4 à 6 chiffres)"
          name="codeEmploye"
          inputMode="numeric"
          autoComplete="off"
          aide="Unique dans le restaurant. Il sert à ouvrir et clôturer la caisse."
          erreur={erreurChamp(etat, "codeEmploye")}
        />
        <Selection
          libelle="Rôle"
          name="roleId"
          options={roles}
          defaultValue={valeurs.roleId ?? roles.at(-1)?.valeur}
          erreur={erreurChamp(etat, "roleId")}
        />
      </div>
      <div>
        <Bouton type="submit" variante="secondaire" enCours={enCours}>
          Créer le compte
        </Bouton>
      </div>
    </form>
  );
}

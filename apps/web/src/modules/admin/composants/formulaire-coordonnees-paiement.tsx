"use client";

import { useActionState } from "react";
import { Bouton, Champ } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import { enregistrerCoordonneesPaiement } from "../actions";

export function FormulaireCoordonneesPaiement({ initial }: { initial: Record<string, string> }) {
  const [etat, action, enCours] = useActionState(enregistrerCoordonneesPaiement, null);
  const valeurs = etat?.valeurs ?? initial;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ
          libelle="Numéro Orange Money"
          name="orangeMoney"
          defaultValue={valeurs.orangeMoney}
          erreur={erreurChamp(etat, "orangeMoney")}
        />
        <Champ
          libelle="Numéro Wave"
          name="wave"
          defaultValue={valeurs.wave}
          erreur={erreurChamp(etat, "wave")}
        />
      </div>
      <Champ
        libelle="Coordonnées de virement"
        name="virement"
        defaultValue={valeurs.virement}
        aide="Banque, titulaire, IBAN ou RIB."
        erreur={erreurChamp(etat, "virement")}
      />
      <div>
        <Bouton type="submit" enCours={enCours}>
          Enregistrer les coordonnées
        </Bouton>
      </div>
    </form>
  );
}

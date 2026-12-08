"use client";

import { useActionState } from "react";
import { PAYS } from "@restoeat/shared";
import { Bouton, Champ, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import { creerRestaurant } from "../actions";

const OPTIONS_PAYS = [
  { valeur: "", libelle: "Choisissez un pays" },
  ...PAYS.map((pays) => ({
    valeur: pays.code,
    libelle: `${pays.nom} (${pays.devise === "EUR" ? "euro" : "franc CFA"})`,
  })),
];

export function FormulaireCreationRestaurant() {
  const [etat, action, enCours] = useActionState(creerRestaurant, null);
  const valeurs = etat?.valeurs ?? {};
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      <Champ
        libelle="Nom du restaurant"
        name="nom"
        autoComplete="organization"
        defaultValue={valeurs.nom}
        erreur={erreurChamp(etat, "nom")}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ
          libelle="Ville"
          name="ville"
          autoComplete="address-level2"
          defaultValue={valeurs.ville}
          erreur={erreurChamp(etat, "ville")}
        />
        <Selection
          libelle="Pays"
          name="pays"
          options={OPTIONS_PAYS}
          defaultValue={valeurs.pays ?? ""}
          aide="Détermine la devise et le fuseau horaire."
          erreur={erreurChamp(etat, "pays")}
        />
      </div>
      <div>
        <Bouton type="submit" enCours={enCours}>
          Créer mon restaurant
        </Bouton>
      </div>
    </form>
  );
}

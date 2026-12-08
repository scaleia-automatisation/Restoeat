"use client";

import { useActionState, useState } from "react";
import { MONNAIES, monnaieParDefaut, PAYS } from "@restoeat/shared";
import { Bouton, Champ, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import { creerRestaurant } from "../actions";

const OPTIONS_PAYS = [
  { valeur: "", libelle: "Choisissez un pays" },
  ...PAYS.map((pays) => ({
    valeur: pays.code,
    libelle: pays.nom,
  })),
];

export function FormulaireCreationRestaurant() {
  const [etat, action, enCours] = useActionState(creerRestaurant, null);
  const valeurs = etat?.valeurs ?? {};
  // La monnaie proposée suit le pays choisi (dirham au Maroc, franc CFA ailleurs), modifiable.
  const [pays, setPays] = useState(valeurs.pays ?? "");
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
          onChange={(evenement) => setPays(evenement.target.value)}
          aide="Détermine le fuseau horaire."
          erreur={erreurChamp(etat, "pays")}
        />
      </div>
      <Selection
        libelle="Monnaie"
        name="monnaie"
        key={pays}
        options={MONNAIES}
        defaultValue={
          valeurs.monnaie && pays === valeurs.pays ? valeurs.monnaie : monnaieParDefaut(pays)
        }
        aide="Modifiable ensuite dans les paramètres du restaurant."
        erreur={erreurChamp(etat, "monnaie")}
      />
      <div>
        <Bouton type="submit" enCours={enCours}>
          Créer mon restaurant
        </Bouton>
      </div>
    </form>
  );
}

"use client";

import { useActionState, useState } from "react";
import { FUSEAUX, MONNAIES, PAYS_PARAMETRES, paysParCode } from "@restoeat/shared";
import { Bouton, Champ, ChampHeure, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";
import { optionsVilles } from "../options-villes";
import { ChampsPosition } from "./champs-position";

const OPTIONS_PAYS = PAYS_PARAMETRES.map((pays) => ({ valeur: pays.code, libelle: pays.nom }));

export interface InfosRestaurantInitiales {
  nom: string;
  raisonSociale: string;
  numeroEntreprise: string;
  numeroTva: string;
  adresse: string;
  codePostal: string;
  pays: string;
  ville: string;
  latitude: string;
  longitude: string;
  telephone: string;
  emailContact: string;
  monnaie: string;
  fuseauHoraire: string;
  heureDebutJournee: string;
}

export function FormulaireInfosRestaurant({
  action: actionServeur,
  initial,
  villes,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  initial: InfosRestaurantInitiales;
  /** Noms des villes proposées, par code de pays. */
  villes: Record<string, string[]>;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  const valeurs: Record<string, string> = etat?.valeurs ?? { ...initial };
  // Les villes et le fuseau horaire proposés suivent le pays choisi.
  const [pays, setPays] = useState(initial.pays);
  const paysModifie = pays !== valeurs.pays;
  const champ = (nom: keyof InfosRestaurantInitiales) => ({
    name: nom,
    defaultValue: valeurs[nom],
    erreur: erreurChamp(etat, nom),
  });
  return (
    <form
      action={action}
      className="flex flex-col gap-4"
      noValidate
      aria-label="Informations du restaurant"
    >
      <RetourFormulaire etat={etat} />
      <Champ libelle="Nom affiché" {...champ("nom")} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ libelle="Raison sociale" {...champ("raisonSociale")} />
        <Champ
          libelle="Numéro d'entreprise"
          aide="SIRET, NINEA, RCCM…"
          {...champ("numeroEntreprise")}
        />
        <Champ libelle="Numéro de TVA" {...champ("numeroTva")} />
        <Champ libelle="Téléphone" type="tel" autoComplete="tel" {...champ("telephone")} />
      </div>
      <Champ libelle="Adresse" autoComplete="street-address" {...champ("adresse")} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Selection
          libelle="Pays"
          options={OPTIONS_PAYS}
          {...champ("pays")}
          onChange={(evenement) => setPays(evenement.target.value)}
        />
        <Selection
          key={`ville-${pays}`}
          libelle="Ville"
          options={optionsVilles(villes[pays], pays, pays === initial.pays ? initial.ville : "")}
          {...champ("ville")}
          defaultValue={paysModifie ? "" : valeurs.ville}
        />
        <Champ libelle="Code postal" autoComplete="postal-code" {...champ("codePostal")} />
      </div>
      <ChampsPosition latitude={champ("latitude")} longitude={champ("longitude")} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ
          libelle="E-mail de contact"
          type="email"
          autoComplete="email"
          {...champ("emailContact")}
        />
        <ChampHeure
          libelle="Début de la journée"
          aide="00:00 : la journée change à minuit et les numéros repartent à 1. Ne la retardez que si vous fermez tard : jusqu'à cette heure, les commandes comptent pour la veille."
          {...champ("heureDebutJournee")}
        />
      </div>
      <Selection
        libelle="Monnaie"
        options={MONNAIES}
        aide="Monnaie des prix, des encaissements et des tickets."
        {...champ("monnaie")}
      />
      <Selection
        key={`fuseau-${pays}`}
        libelle="Fuseau horaire"
        options={FUSEAUX}
        aide="Suit le pays choisi. Heure affichée sur les commandes, la caisse, les écrans et les tickets."
        {...champ("fuseauHoraire")}
        defaultValue={paysModifie ? paysParCode(pays)?.fuseau : valeurs.fuseauHoraire}
      />
      <div>
        <Bouton type="submit" enCours={enCours}>
          Enregistrer
        </Bouton>
      </div>
    </form>
  );
}

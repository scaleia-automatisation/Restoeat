"use client";

import { useActionState } from "react";
import { FUSEAUX, MONNAIES } from "@restoeat/shared";
import { Bouton, Champ, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";

export interface InfosRestaurantInitiales {
  nom: string;
  raisonSociale: string;
  numeroEntreprise: string;
  numeroTva: string;
  adresse: string;
  codePostal: string;
  ville: string;
  telephone: string;
  emailContact: string;
  monnaie: string;
  fuseauHoraire: string;
  heureDebutJournee: string;
}

export function FormulaireInfosRestaurant({
  action: actionServeur,
  initial,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  initial: InfosRestaurantInitiales;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  const valeurs: Record<string, string> = etat?.valeurs ?? { ...initial };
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
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ libelle="Code postal" autoComplete="postal-code" {...champ("codePostal")} />
        <Champ libelle="Ville" autoComplete="address-level2" {...champ("ville")} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ
          libelle="E-mail de contact"
          type="email"
          autoComplete="email"
          {...champ("emailContact")}
        />
        <Champ
          libelle="Début de la journée"
          type="time"
          aide="Heure à laquelle la journée de service commence (numérotation, clôture)."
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
        libelle="Fuseau horaire"
        options={FUSEAUX}
        aide="Heure affichée sur les commandes, la caisse, les écrans et les tickets."
        {...champ("fuseauHoraire")}
      />
      <div>
        <Bouton type="submit" enCours={enCours}>
          Enregistrer
        </Bouton>
      </div>
    </form>
  );
}

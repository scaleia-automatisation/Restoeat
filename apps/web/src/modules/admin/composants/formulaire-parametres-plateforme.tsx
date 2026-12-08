"use client";

import { useActionState } from "react";
import { Bouton, Champ } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import { enregistrerParametresPlateforme } from "../actions";

export function FormulaireParametresPlateforme({ initial }: { initial: Record<string, string> }) {
  const [etat, action, enCours] = useActionState(enregistrerParametresPlateforme, null);
  const valeurs = etat?.valeurs ?? initial;
  const champ = (nom: string) => ({
    name: nom,
    defaultValue: valeurs[nom],
    erreur: erreurChamp(etat, nom),
  });
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      <Champ libelle="Nom affiché" {...champ("contactNom")} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ libelle="E-mail du support" type="email" {...champ("contactEmail")} />
        <Champ libelle="Téléphone du support" type="tel" {...champ("contactTelephone")} />
      </div>
      <Champ
        libelle="Délai de grâce (jours)"
        type="number"
        min={0}
        max={60}
        aide="Durée pendant laquelle un restaurant en retard de paiement garde l'accès avant suspension."
        {...champ("delaiGraceJours")}
      />
      <div>
        <Bouton type="submit" enCours={enCours}>
          Enregistrer
        </Bouton>
      </div>
    </form>
  );
}

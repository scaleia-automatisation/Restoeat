"use client";

import { useActionState } from "react";
import { Bouton, Champ, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import { enregistrerParametresPlateforme } from "../actions";
import { libelleJours, optionsNombre, suite } from "@/lib/options-nombre";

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
      <Selection
        libelle="Délai de grâce"
        options={optionsNombre(
          [...suite(0, 7), 10, 14, 21, 30, 45, 60],
          (jours) => (jours === 0 ? "Aucun" : libelleJours(jours)),
          initial.delaiGraceJours,
        )}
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

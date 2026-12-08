"use client";

import { useActionState } from "react";
import { Bouton, Champ, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";

const TYPES = [
  { valeur: "exceptionnelle", libelle: "Fermeture exceptionnelle" },
  { valeur: "ferie", libelle: "Jour férié" },
  { valeur: "vacances", libelle: "Vacances" },
];

export function FormulaireFermeture({
  action: actionServeur,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  const saisies = etat && !etat.ok ? etat.valeurs : undefined;
  return (
    <form
      action={action}
      className="flex flex-col gap-3"
      noValidate
      aria-label="Nouvelle fermeture"
      key={etat ? JSON.stringify(etat) : "initial"}
    >
      <RetourFormulaire etat={etat} />
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-48">
          <Selection
            libelle="Type"
            name="type"
            options={TYPES}
            defaultValue={saisies?.type ?? "exceptionnelle"}
          />
        </div>
        <div className="w-40">
          <Champ
            libelle="Du"
            name="debut"
            type="date"
            defaultValue={saisies?.debut}
            erreur={erreurChamp(etat, "debut")}
          />
        </div>
        <div className="w-40">
          <Champ
            libelle="Au"
            name="fin"
            type="date"
            defaultValue={saisies?.fin}
            erreur={erreurChamp(etat, "fin")}
          />
        </div>
        <div className="min-w-48 flex-1">
          <Champ
            libelle="Motif (facultatif)"
            name="motif"
            defaultValue={saisies?.motif}
            erreur={erreurChamp(etat, "motif")}
          />
        </div>
        <Bouton type="submit" variante="secondaire" enCours={enCours}>
          Ajouter la fermeture
        </Bouton>
      </div>
    </form>
  );
}

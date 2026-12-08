"use client";

import { useActionState } from "react";
import { Bouton, Champ, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";

const OPTIONS = [
  { valeur: "suspendu", libelle: "Suspendre" },
  { valeur: "actif", libelle: "Réactiver" },
  { valeur: "resilie", libelle: "Résilier" },
];

export function FormulaireStatutRestaurant({
  action: actionServeur,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  const valeurs = etat?.ok ? {} : (etat?.valeurs ?? {});
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <Selection
          libelle="Action"
          name="statut"
          options={OPTIONS}
          defaultValue={valeurs.statut ?? "suspendu"}
          erreur={erreurChamp(etat, "statut")}
        />
        <Champ
          libelle="Motif"
          name="motif"
          defaultValue={valeurs.motif}
          aide="Affiché au restaurant suspendu. Obligatoire pour suspendre ou résilier."
          erreur={erreurChamp(etat, "motif")}
        />
      </div>
      <div>
        <Bouton type="submit" variante="danger" enCours={enCours}>
          Changer le statut
        </Bouton>
      </div>
    </form>
  );
}

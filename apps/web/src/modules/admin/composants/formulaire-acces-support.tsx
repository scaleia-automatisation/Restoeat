"use client";

import { useActionState } from "react";
import { DUREES_ACCES_SUPPORT } from "@restoeat/shared";
import { Bouton, Champ, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";

const MODES = [
  { valeur: "lecture", libelle: "Lecture seule" },
  { valeur: "intervention", libelle: "Intervention (modifications possibles)" },
];

const DUREES = DUREES_ACCES_SUPPORT.map((minutes) => ({
  valeur: String(minutes),
  libelle: minutes < 60 ? `${minutes} minutes` : `${minutes / 60} heure${minutes > 60 ? "s" : ""}`,
}));

export function FormulaireAccesSupport({
  action: actionServeur,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  const valeurs = etat?.valeurs ?? {};
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      <Champ
        libelle="Motif de l'accès"
        name="motif"
        defaultValue={valeurs.motif}
        aide="Visible dans le journal d'activité."
        erreur={erreurChamp(etat, "motif")}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Selection
          libelle="Mode"
          name="mode"
          options={MODES}
          defaultValue={valeurs.mode ?? "lecture"}
          erreur={erreurChamp(etat, "mode")}
        />
        <Selection
          libelle="Durée"
          name="duree"
          options={DUREES}
          defaultValue={valeurs.duree ?? "30"}
          erreur={erreurChamp(etat, "duree")}
        />
      </div>
      <div>
        <Bouton type="submit" enCours={enCours}>
          Ouvrir l&apos;espace du restaurant
        </Bouton>
      </div>
    </form>
  );
}

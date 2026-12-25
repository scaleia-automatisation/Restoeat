"use client";

import { useActionState } from "react";
import { DEVISES, MOYENS_REGLEMENT, nomDevise, type Devise } from "@restoeat/shared";
import { Bouton, Champ, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";
import { optionsNombre, suite } from "@/lib/options-nombre";

const OPTIONS_DEVISES = (Object.keys(DEVISES) as Devise[]).map((devise) => ({
  valeur: devise,
  libelle: `${devise} (${nomDevise(devise)})`,
}));

export function FormulairePaiementManuel({
  action: actionServeur,
  devise,
  montantSuggere,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  devise: Devise;
  montantSuggere: string;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  const valeurs = etat?.ok ? {} : (etat?.valeurs ?? {});
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ
          libelle="Montant reçu"
          name="montant"
          inputMode="decimal"
          defaultValue={valeurs.montant ?? montantSuggere}
          erreur={erreurChamp(etat, "montant")}
        />
        <Selection
          libelle="Devise"
          name="devise"
          options={OPTIONS_DEVISES}
          defaultValue={valeurs.devise ?? devise}
          erreur={erreurChamp(etat, "devise")}
        />
        <Selection
          libelle="Moyen de paiement"
          name="moyen"
          options={MOYENS_REGLEMENT}
          defaultValue={valeurs.moyen ?? "orange_money"}
          erreur={erreurChamp(etat, "moyen")}
        />
        <Selection
          libelle="Nombre de mois payés"
          name="mois"
          options={optionsNombre([...suite(1, 12), 18, 24], (mois) => `${mois} mois`)}
          defaultValue={valeurs.mois ?? "1"}
          erreur={erreurChamp(etat, "mois")}
        />
      </div>
      <Champ
        libelle="Référence de la transaction"
        name="reference"
        defaultValue={valeurs.reference}
        aide="Numéro de transaction Orange Money, Wave ou du virement."
        erreur={erreurChamp(etat, "reference")}
      />
      <div>
        <Bouton type="submit" enCours={enCours}>
          Enregistrer le paiement
        </Bouton>
      </div>
    </form>
  );
}

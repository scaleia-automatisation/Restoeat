"use client";

import { useActionState } from "react";
import type { Devise } from "@restoeat/shared";
import { Bouton, Champ, ChampMontant } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";

export function FormulairePrix({
  action: actionServeur,
  libelle,
  devise,
  montant,
  stripePriceId,
  avecStripe,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  libelle: string;
  devise: Devise;
  montant: string;
  stripePriceId: string;
  avecStripe: boolean;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  const valeurs = etat?.valeurs ?? { montant, stripePriceId };
  return (
    <form action={action} className="flex flex-col gap-2" noValidate>
      <RetourFormulaire etat={etat} />
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-40">
          <ChampMontant
            libelle={libelle}
            name="montant"
            devise={devise}
            defaultValue={valeurs.montant}
            erreur={erreurChamp(etat, "montant")}
          />
        </div>
        {avecStripe ? (
          <div className="min-w-56 flex-1">
            <Champ
              libelle="Prix Stripe (price_…)"
              name="stripePriceId"
              defaultValue={valeurs.stripePriceId}
              erreur={erreurChamp(etat, "stripePriceId")}
            />
          </div>
        ) : null}
        <Bouton type="submit" variante="secondaire" enCours={enCours}>
          Enregistrer
        </Bouton>
      </div>
    </form>
  );
}

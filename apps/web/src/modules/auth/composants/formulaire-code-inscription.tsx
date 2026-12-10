"use client";

import { useActionState, useState, useTransition } from "react";
import { Alerte, Bouton, Champ } from "@/components/ui";
import { renvoyerCodeInscription, validerCodeInscription } from "../inscription";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";

/** Étape 2 de l'inscription : saisie du code à 6 chiffres reçu par e-mail. */
export function FormulaireCodeInscription() {
  const [etat, action, enCours] = useActionState(validerCodeInscription, null);
  const [envoi, setEnvoi] = useState<{ ton: "succes" | "danger"; message: string } | null>(null);
  const [demande, lancer] = useTransition();

  function renvoyer() {
    lancer(async () => {
      const resultat = await renvoyerCodeInscription();
      setEnvoi(
        resultat.ok
          ? { ton: "succes", message: "Un nouveau code vient de vous être envoyé." }
          : { ton: "danger", message: resultat.erreur.message },
      );
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {envoi ? <Alerte ton={envoi.ton}>{envoi.message}</Alerte> : null}
      <form action={action} className="flex flex-col gap-4" noValidate>
        <RetourFormulaire etat={etat} />
        <Champ
          libelle="Code à 6 chiffres"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          required
          autoFocus
          className="text-center text-2xl tracking-[0.5em]"
          erreur={erreurChamp(etat, "code")}
        />
        <Bouton type="submit" taille="grande" enCours={enCours}>
          Valider
        </Bouton>
      </form>
      <Bouton type="button" variante="secondaire" onClick={renvoyer} enCours={demande}>
        Renvoyer un code
      </Bouton>
    </div>
  );
}

"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Alerte, Bouton, Champ } from "@/components/ui";
import { verifierDoubleAuthentification } from "../actions";
import { demanderCodeDoubleAuthentification } from "../double-authentification";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";

/**
 * Saisie du code reçu par e-mail. Sans code en cours (expiré, bloqué ou non parti),
 * seul le bouton pour en recevoir un est proposé.
 */
export function FormulaireCodeDoubleAuthentification({
  suivant,
  codeEnCours,
}: {
  suivant?: string;
  codeEnCours: boolean;
}) {
  const router = useRouter();
  const [etat, action, enCours] = useActionState(verifierDoubleAuthentification, null);
  const [envoi, setEnvoi] = useState<{ ton: "succes" | "danger"; message: string } | null>(null);
  const [demande, lancer] = useTransition();

  function demanderCode() {
    lancer(async () => {
      const resultat = await demanderCodeDoubleAuthentification();
      if (resultat.ok) {
        setEnvoi({ ton: "succes", message: "Un nouveau code vient de vous être envoyé." });
        router.refresh();
      } else {
        setEnvoi({ ton: "danger", message: resultat.erreur.message });
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {envoi ? <Alerte ton={envoi.ton}>{envoi.message}</Alerte> : null}
      {codeEnCours ? (
        <form action={action} className="flex flex-col gap-4" noValidate>
          <RetourFormulaire etat={etat} />
          {suivant ? <input type="hidden" name="suivant" value={suivant} /> : null}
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
      ) : null}
      <Bouton
        type="button"
        variante={codeEnCours ? "secondaire" : "principal"}
        taille={codeEnCours ? "normale" : "grande"}
        onClick={demanderCode}
        enCours={demande}
      >
        {codeEnCours ? "Renvoyer un code" : "Recevoir un code par e-mail"}
      </Bouton>
    </div>
  );
}

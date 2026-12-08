"use client";

import { useActionState, useState, useTransition } from "react";
import { Alerte, Bouton, Champ } from "@/components/ui";
import {
  confirmerActivation,
  demarrerActivation,
  type ActivationEnCours,
} from "../double-authentification";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";

export function ActivationDoubleAuthentification({ suivant }: { suivant?: string }) {
  const [activation, setActivation] = useState<ActivationEnCours | null>(null);
  const [erreurDemarrage, setErreurDemarrage] = useState<string | null>(null);
  const [demarrage, lancer] = useTransition();
  const [etat, action, enCours] = useActionState(confirmerActivation, null);

  function demarrer() {
    lancer(async () => {
      const resultat = await demarrerActivation();
      if (resultat.ok) {
        setActivation(resultat.donnees);
        setErreurDemarrage(null);
      } else {
        setErreurDemarrage(resultat.erreur.message);
      }
    });
  }

  if (!activation) {
    return (
      <div className="flex flex-col gap-3">
        {erreurDemarrage ? <Alerte ton="danger">{erreurDemarrage}</Alerte> : null}
        <div>
          <Bouton onClick={demarrer} enCours={demarrage}>
            Activer la double authentification
          </Bouton>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm text-texte-doux">
        <li>
          Ouvrez une application d&apos;authentification (Google Authenticator, Microsoft
          Authenticator…).
        </li>
        <li>Scannez ce QR code, ou saisissez la clé affichée dessous.</li>
        <li>Saisissez le code à 6 chiffres affiché par l&apos;application.</li>
      </ol>
      {/* Le QR code est une image SVG fournie par Supabase (data URL). */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={activation.qrCode}
        alt="QR code à scanner"
        className="size-48 rounded-xl bg-white p-2"
      />
      <p className="text-sm">
        Clé :{" "}
        <code
          className="rounded bg-surface-relief px-2 py-1 font-mono text-xs"
          data-testid="cle-totp"
        >
          {activation.secret}
        </code>
      </p>
      <form action={action} className="flex flex-col gap-4" noValidate>
        <RetourFormulaire etat={etat} />
        <input type="hidden" name="facteurId" value={activation.facteurId} />
        {suivant ? <input type="hidden" name="suivant" value={suivant} /> : null}
        <Champ
          libelle="Code à 6 chiffres"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          erreur={erreurChamp(etat, "code")}
        />
        <div>
          <Bouton type="submit" enCours={enCours}>
            Confirmer l&apos;activation
          </Bouton>
        </div>
      </form>
    </div>
  );
}

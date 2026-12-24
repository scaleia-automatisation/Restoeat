"use client";

import { useActionState, useState } from "react";
import { LIBELLES_SUJET_CONTACT, SUJETS_CONTACT, type SujetContact } from "@restoeat/shared";
import { Alerte, Bouton, Champ, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import { envoyerMessageContact } from "../actions";

const OPTIONS = SUJETS_CONTACT.map((sujet) => ({
  valeur: sujet,
  libelle: LIBELLES_SUJET_CONTACT[sujet],
}));

/** Formulaire de contact public ; l'objet choisi décide de la boîte qui reçoit le message. */
export function FormulaireContact({ sujetInitial }: { sujetInitial: SujetContact }) {
  const [etat, action, enCours] = useActionState(envoyerMessageContact, null);
  const [sujet, setSujet] = useState<string>(etat?.valeurs?.sujet ?? sujetInitial);
  if (etat?.ok) return <Alerte ton="succes">{etat.message}</Alerte>;
  const erreurMessage = erreurChamp(etat, "message");
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      <Selection
        libelle="Objet"
        name="sujet"
        options={OPTIONS}
        value={sujet}
        onChange={(e) => setSujet(e.target.value)}
        erreur={erreurChamp(etat, "sujet")}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ
          libelle="Votre nom"
          name="nom"
          autoComplete="name"
          required
          maxLength={100}
          defaultValue={etat?.valeurs?.nom}
          erreur={erreurChamp(etat, "nom")}
        />
        <Champ
          libelle="Votre e-mail"
          name="email"
          type="email"
          autoComplete="email"
          required
          aide="Pour vous répondre."
          defaultValue={etat?.valeurs?.email}
          erreur={erreurChamp(etat, "email")}
        />
        <Champ
          libelle="Téléphone (facultatif)"
          name="telephone"
          type="tel"
          autoComplete="tel"
          maxLength={30}
          defaultValue={etat?.valeurs?.telephone}
          erreur={erreurChamp(etat, "telephone")}
        />
        {sujet === "commande" ? (
          <Champ
            libelle="N° de commande ou code de suivi (facultatif)"
            name="commande"
            maxLength={40}
            defaultValue={etat?.valeurs?.commande}
            erreur={erreurChamp(etat, "commande")}
          />
        ) : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="champ-message" className="text-sm font-medium">
          Votre message
        </label>
        <textarea
          id="champ-message"
          name="message"
          rows={6}
          maxLength={4000}
          required
          defaultValue={etat?.valeurs?.message}
          aria-invalid={erreurMessage ? true : undefined}
          aria-describedby={erreurMessage ? "erreur-message" : undefined}
          className="rounded-xl border border-bordure bg-surface px-3.5 py-2 text-base"
        />
        {erreurMessage ? (
          <p id="erreur-message" className="text-sm text-danger">
            {erreurMessage}
          </p>
        ) : null}
      </div>
      {/* Champ piège : invisible pour les personnes, rempli par les robots. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="champ-site">Site web</label>
        <input id="champ-site" name="site" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <Bouton type="submit" enCours={enCours} className="self-start">
        Envoyer mon message
      </Bouton>
    </form>
  );
}

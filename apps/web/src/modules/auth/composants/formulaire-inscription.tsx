"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Bouton, Champ } from "@/components/ui";
import { demanderInscription } from "../inscription";
import { ChampTelephone } from "./champ-telephone";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";

/** Étape 1 de l'inscription : prénom, nom, téléphone et e-mail. Le mot de passe vient après le code. */
export function FormulaireInscription({ suivant }: { suivant?: string }) {
  const [etat, action, enCours] = useActionState(demanderInscription, null);
  const erreurTelephone = erreurChamp(etat, "telephone") ?? erreurChamp(etat, "pays");
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      {suivant ? <input type="hidden" name="suivant" value={suivant} /> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ
          libelle="Prénom"
          name="prenom"
          autoComplete="given-name"
          required
          maxLength={80}
          defaultValue={etat?.valeurs?.prenom}
          erreur={erreurChamp(etat, "prenom")}
        />
        <Champ
          libelle="Nom"
          name="nom"
          autoComplete="family-name"
          required
          maxLength={80}
          defaultValue={etat?.valeurs?.nom}
          erreur={erreurChamp(etat, "nom")}
        />
      </div>
      <ChampTelephone
        paysParDefaut={etat?.valeurs?.pays}
        numeroParDefaut={etat?.valeurs?.telephone}
        erreur={erreurTelephone}
      />
      <Champ
        libelle="E-mail"
        name="email"
        type="email"
        autoComplete="email"
        required
        aide="Nous y envoyons un code de confirmation à 6 chiffres."
        defaultValue={etat?.valeurs?.email}
        erreur={erreurChamp(etat, "email")}
      />
      <div className="flex flex-col gap-1">
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            name="cgu"
            defaultChecked={etat?.valeurs?.cgu === "on"}
            aria-invalid={erreurChamp(etat, "cgu") ? true : undefined}
            aria-describedby={erreurChamp(etat, "cgu") ? "erreur-cgu" : undefined}
            className="mt-0.5 size-4"
          />
          <span>
            J&apos;accepte les{" "}
            <Link href="/cgu" target="_blank" className="text-marque hover:underline">
              conditions d&apos;utilisation
            </Link>{" "}
            et la{" "}
            <Link href="/confidentialite" target="_blank" className="text-marque hover:underline">
              politique de confidentialité
            </Link>
            .
          </span>
        </label>
        {erreurChamp(etat, "cgu") ? (
          <p id="erreur-cgu" className="text-sm text-danger">
            {erreurChamp(etat, "cgu")}
          </p>
        ) : null}
      </div>
      <Bouton type="submit" taille="grande" enCours={enCours}>
        Recevoir mon code
      </Bouton>
    </form>
  );
}

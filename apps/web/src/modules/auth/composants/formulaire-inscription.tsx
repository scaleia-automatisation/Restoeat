"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Alerte, Bouton, Champ } from "@/components/ui";
import { sInscrire } from "../actions";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";

export function FormulaireInscription() {
  const [etat, action, enCours] = useActionState(sInscrire, null);
  if (etat?.ok) return <Alerte ton="succes">{etat.message}</Alerte>;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Champ
          libelle="Prénom"
          name="prenom"
          autoComplete="given-name"
          required
          defaultValue={etat?.valeurs?.prenom}
          erreur={erreurChamp(etat, "prenom")}
        />
        <Champ
          libelle="Nom"
          name="nom"
          autoComplete="family-name"
          required
          defaultValue={etat?.valeurs?.nom}
          erreur={erreurChamp(etat, "nom")}
        />
      </div>
      <Champ
        libelle="E-mail"
        name="email"
        type="email"
        autoComplete="email"
        required
        defaultValue={etat?.valeurs?.email}
        erreur={erreurChamp(etat, "email")}
      />
      <Champ
        libelle="Mot de passe"
        name="motDePasse"
        type="password"
        autoComplete="new-password"
        required
        aide="Au moins 10 caractères, avec des lettres et des chiffres."
        erreur={erreurChamp(etat, "motDePasse")}
      />
      <Champ
        libelle="Confirmer le mot de passe"
        name="confirmation"
        type="password"
        autoComplete="new-password"
        required
        erreur={erreurChamp(etat, "confirmation")}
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
        Créer mon compte
      </Bouton>
    </form>
  );
}

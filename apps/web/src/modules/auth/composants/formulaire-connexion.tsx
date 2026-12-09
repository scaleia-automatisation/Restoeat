"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Bouton, Champ, ChampMotDePasse } from "@/components/ui";
import { seConnecter } from "../actions";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";

export function FormulaireConnexion({ suivant }: { suivant?: string }) {
  const [etat, action, enCours] = useActionState(seConnecter, null);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      {suivant ? <input type="hidden" name="suivant" value={suivant} /> : null}
      <Champ
        libelle="E-mail ou identifiant"
        name="identifiant"
        autoComplete="username"
        autoCapitalize="none"
        required
        defaultValue={etat?.valeurs?.identifiant}
        erreur={erreurChamp(etat, "identifiant")}
      />
      <ChampMotDePasse
        libelle="Mot de passe"
        name="motDePasse"
        autoComplete="current-password"
        required
        erreur={erreurChamp(etat, "motDePasse")}
      />
      <div className="-mt-1 text-right">
        <Link
          href="/mot-de-passe-oublie"
          className="text-sm font-medium text-marque hover:underline"
        >
          Mot de passe oublié ?
        </Link>
      </div>
      <Bouton type="submit" taille="grande" enCours={enCours}>
        Se connecter
      </Bouton>
    </form>
  );
}

"use client";

import { useActionState } from "react";
import { Alerte, Bouton, Champ } from "@/components/ui";
import { demanderReinitialisation } from "../actions";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";

export function FormulaireMotDePasseOublie() {
  const [etat, action, enCours] = useActionState(demanderReinitialisation, null);
  if (etat?.ok) return <Alerte ton="succes">{etat.message}</Alerte>;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      <Champ
        libelle="E-mail"
        name="email"
        type="email"
        autoComplete="email"
        required
        defaultValue={etat?.valeurs?.email}
        erreur={erreurChamp(etat, "email")}
      />
      <Bouton type="submit" taille="grande" enCours={enCours}>
        Recevoir le lien
      </Bouton>
    </form>
  );
}

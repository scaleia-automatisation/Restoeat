"use client";

import { useActionState } from "react";
import { Bouton, Champ } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import { enregistrerInformationsLegales } from "../actions";

const CHAMPS: { nom: string; libelle: string; aide?: string; type?: string }[] = [
  { nom: "raisonSociale", libelle: "Raison sociale" },
  { nom: "formeJuridique", libelle: "Forme juridique", aide: "Par exemple SARL, SAS, SUARL." },
  { nom: "capital", libelle: "Capital social" },
  { nom: "siege", libelle: "Adresse du siège" },
  { nom: "registre", libelle: "Registre du commerce (RCCM, RCS…)" },
  { nom: "identifiantFiscal", libelle: "Identifiant fiscal (NINEA, NIF…)" },
  { nom: "directeurPublication", libelle: "Directeur de la publication" },
  { nom: "emailContact", libelle: "E-mail de contact", type: "email" },
  {
    nom: "emailDonnees",
    libelle: "E-mail pour les données personnelles",
    type: "email",
    aide: "Reçoit les questions sur les données (délégué à la protection des données s'il existe).",
  },
  { nom: "hebergeur", libelle: "Hébergeur de l'application" },
  { nom: "hebergeurDonnees", libelle: "Hébergeur de la base de données" },
];

export function FormulaireInformationsLegales({ initial }: { initial: Record<string, string> }) {
  const [etat, action, enCours] = useActionState(enregistrerInformationsLegales, null);
  const valeurs = etat?.valeurs ?? initial;
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      <div className="grid gap-4 sm:grid-cols-2">
        {CHAMPS.map((champ) => (
          <Champ
            key={champ.nom}
            libelle={champ.libelle}
            name={champ.nom}
            type={champ.type}
            aide={champ.aide}
            defaultValue={valeurs[champ.nom]}
            erreur={erreurChamp(etat, champ.nom)}
          />
        ))}
      </div>
      <div>
        <Bouton type="submit" enCours={enCours}>
          Enregistrer les informations légales
        </Bouton>
      </div>
    </form>
  );
}

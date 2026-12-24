"use client";

import { useActionState, useState } from "react";
import {
  deviseDuRestaurant,
  formaterMontant,
  JOURS_ESSAI,
  MONNAIES,
  monnaieParDefaut,
  PAYS,
  type CodeFormule,
  type Monnaie,
} from "@restoeat/shared";
import { Bouton, Champ, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { Formule } from "@/modules/abonnements/requetes";
import { creerRestaurant } from "../actions";
import { optionsVilles } from "../options-villes";

const OPTIONS_PAYS = [
  { valeur: "", libelle: "Choisissez un pays" },
  ...PAYS.map((pays) => ({
    valeur: pays.code,
    libelle: pays.nom,
  })),
];

const RESUMES: Record<CodeFormule, string> = {
  essentielle: "L'essentiel pour vendre : commandes, encaissements, à emporter et livraison.",
  premium: "Toutes les fonctionnalités, sans limite d'écrans ni d'imprimantes.",
};

export function FormulaireCreationRestaurant({
  formules,
  villes,
}: {
  formules: Formule[];
  /** Noms des villes proposées, par code de pays. */
  villes: Record<string, string[]>;
}) {
  const [etat, action, enCours] = useActionState(creerRestaurant, null);
  const valeurs = etat?.valeurs ?? {};
  // La monnaie proposée suit le pays choisi (dirham au Maroc, franc CFA ailleurs), modifiable.
  const [pays, setPays] = useState(valeurs.pays ?? "");
  const [monnaieChoisie, setMonnaieChoisie] = useState<Monnaie | null>(
    (valeurs.monnaie as Monnaie | undefined) ?? null,
  );
  const devise = deviseDuRestaurant(pays, monnaieChoisie ?? monnaieParDefaut(pays));
  const erreurFormule = erreurChamp(etat, "formule");
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <RetourFormulaire etat={etat} />
      <Champ
        libelle="Nom du restaurant"
        name="nom"
        autoComplete="organization"
        defaultValue={valeurs.nom}
        erreur={erreurChamp(etat, "nom")}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Selection
          libelle="Pays"
          name="pays"
          options={OPTIONS_PAYS}
          defaultValue={valeurs.pays ?? ""}
          onChange={(evenement) => {
            setPays(evenement.target.value);
            setMonnaieChoisie(null);
          }}
          aide="Détermine le fuseau horaire."
          erreur={erreurChamp(etat, "pays")}
        />
        <Selection
          libelle="Ville"
          name="ville"
          key={`ville-${pays}`}
          options={optionsVilles(villes[pays], pays)}
          defaultValue={pays === valeurs.pays ? (valeurs.ville ?? "") : ""}
          erreur={erreurChamp(etat, "ville")}
        />
      </div>
      <Selection
        libelle="Monnaie"
        name="monnaie"
        key={pays}
        options={MONNAIES}
        defaultValue={
          valeurs.monnaie && pays === valeurs.pays ? valeurs.monnaie : monnaieParDefaut(pays)
        }
        onChange={(evenement) => setMonnaieChoisie(evenement.target.value as Monnaie)}
        aide="Modifiable ensuite dans les paramètres du restaurant."
        erreur={erreurChamp(etat, "monnaie")}
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">
          Formule : {JOURS_ESSAI} jours d&apos;essai gratuit, sans carte bancaire
        </legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {formules.map((formule) => {
            // Même règle que l'espace Abonnement : pas de prix en dirham, on affiche le franc CFA.
            const prix =
              formule.prix.find((ligne) => ligne.devise === devise) ??
              formule.prix.find((ligne) => ligne.devise === "XOF");
            return (
              <label
                key={formule.code}
                className="flex cursor-pointer items-start gap-3 rounded-xl border border-bordure p-4 has-[:checked]:border-marque"
              >
                <input
                  type="radio"
                  name="formule"
                  value={formule.code}
                  defaultChecked={(valeurs.formule ?? "premium") === formule.code}
                  className="mt-1 size-4 accent-marque"
                />
                <span className="flex flex-col gap-1 text-sm">
                  <span className="font-semibold">{formule.nom}</span>
                  <span className="text-texte-doux">{RESUMES[formule.code]}</span>
                  {prix ? (
                    <span className="tabular-nums">
                      {JOURS_ESSAI} jours gratuits, puis{" "}
                      {formaterMontant(prix.montant, prix.devise)} / mois
                    </span>
                  ) : null}
                </span>
              </label>
            );
          })}
        </div>
        {erreurFormule ? <p className="text-sm text-danger">{erreurFormule}</p> : null}
      </fieldset>
      <div>
        <Bouton type="submit" enCours={enCours}>
          Créer mon restaurant
        </Bouton>
      </div>
    </form>
  );
}

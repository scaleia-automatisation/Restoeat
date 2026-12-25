"use client";

import { useState, useTransition } from "react";
import {
  DEVISES,
  montantPourSaisie,
  POURCENTAGES_REMISE,
  type Devise,
  type TypeRemise,
} from "@restoeat/shared";
import { Badge, Champ, Selection } from "@/components/ui";
import { cn } from "@/lib/cn";
import { CaseACocher } from "@/modules/catalogue/composants/case-a-cocher";
import type { ResultatRemise } from "../actions";
import type { ProfilRemise } from "../requetes";

interface Saisie {
  nom: string;
  type: TypeRemise;
  valeur: string;
  actif: boolean;
}

/** Réglage d'un profil : chaque choix s'enregistre tout seul. */
export function LigneProfilRemise({
  profil,
  devise,
  enregistrer,
  supprimer,
}: {
  profil: ProfilRemise;
  devise: Devise;
  enregistrer: (saisie: Saisie) => Promise<ResultatRemise>;
  supprimer: () => Promise<void>;
}) {
  const [saisie, setSaisie] = useState<Saisie>(() => ({
    nom: profil.nom,
    type: profil.type,
    valeur:
      profil.valeur === 0
        ? ""
        : profil.type === "montant"
          ? montantPourSaisie(profil.valeur, devise)
          : String(profil.valeur),
    actif: profil.actif,
  }));
  const [enregistree, setEnregistree] = useState(saisie);
  const [retour, setRetour] = useState<ResultatRemise | null>(null);
  const [enCours, demarrer] = useTransition();

  function changer(changement: Partial<Saisie>, envoyer: boolean) {
    const suivante = { ...saisie, ...changement };
    setSaisie(suivante);
    setRetour(null);
    if (!envoyer || JSON.stringify(suivante) === JSON.stringify(enregistree)) return;
    demarrer(async () => {
      const resultat = await enregistrer(suivante).catch((): ResultatRemise => ({
        ok: false,
        message: "Non enregistré. Vérifiez la connexion puis réessayez.",
      }));
      setRetour(resultat);
      if (resultat.ok) setEnregistree(suivante);
    });
  }
  const quitter = () => changer({}, true);
  const aRegler = profil.valeur === 0;

  return (
    <li className="flex flex-col gap-3 py-4" aria-label={`Profil ${profil.nom}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="text-base font-bold">{profil.nom}</h3>
        {aRegler ? <Badge ton="alerte">Remise à choisir</Badge> : null}
        {!aRegler && !profil.actif ? <Badge ton="neutre">Désactivé</Badge> : null}
        {profil.employe ? <Badge ton="info">1 repas par employé et par jour</Badge> : null}
        <span role="status" className="text-sm font-medium text-succes">
          {enCours ? "Enregistrement…" : retour?.ok ? "Enregistré" : ""}
        </span>
      </div>
      <div role="group" aria-label={`Remise ${profil.nom}`} className="flex flex-wrap gap-2">
        {POURCENTAGES_REMISE.map((pourcentage) => {
          const choisi = saisie.type === "pourcentage" && saisie.valeur === String(pourcentage);
          return (
            <button
              key={pourcentage}
              type="button"
              aria-pressed={choisi}
              onClick={() => changer({ type: "pourcentage", valeur: String(pourcentage) }, true)}
              className={cn(
                "h-11 min-w-16 rounded-xl border px-3 font-semibold",
                "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
                choisi
                  ? "border-marque bg-marque text-sur-marque"
                  : "border-bordure bg-surface hover:bg-surface-relief",
              )}
            >
              {pourcentage} %
            </button>
          );
        })}
      </div>
      <div className="grid grid-cols-2 items-start gap-3 sm:grid-cols-[1fr_8rem_12rem]">
        <div className="col-span-2 flex flex-col sm:col-span-1">
          <Champ
            libelle="Nom du profil"
            value={saisie.nom}
            maxLength={40}
            autoComplete="off"
            onChange={(evenement) => changer({ nom: evenement.target.value }, false)}
            onBlur={quitter}
          />
        </div>
        <div className="flex flex-col">
          <Champ
            libelle="Autre remise"
            inputMode="decimal"
            autoComplete="off"
            className="w-full"
            value={saisie.valeur}
            onChange={(evenement) => changer({ valeur: evenement.target.value }, false)}
            onBlur={quitter}
          />
        </div>
        <Selection
          libelle="En"
          value={saisie.type}
          onChange={(evenement) =>
            // 20 % ne devient pas 20 FCFA : le montant est à saisir de nouveau.
            changer({ type: evenement.target.value as TypeRemise, valeur: "" }, false)
          }
          options={[
            { valeur: "pourcentage", libelle: "Pourcentage" },
            { valeur: "montant", libelle: `Montant (${DEVISES[devise].symbole})` },
          ]}
        />
      </div>
      {retour && !retour.ok ? (
        <p role="alert" className="text-sm text-danger">
          {retour.message}
        </p>
      ) : null}
      <div className="flex min-h-9 items-center justify-between gap-3">
        <CaseACocher
          libelle="Proposer à la caisse"
          checked={saisie.actif}
          onChange={(evenement) => changer({ actif: evenement.target.checked }, true)}
        />
        {profil.employe ? null : (
          <form action={supprimer}>
            <button
              type="submit"
              className="h-9 rounded-lg px-2 text-sm text-texte-doux hover:text-danger"
              aria-label={`Supprimer le profil ${profil.nom}`}
            >
              Supprimer
            </button>
          </form>
        )}
      </div>
    </li>
  );
}

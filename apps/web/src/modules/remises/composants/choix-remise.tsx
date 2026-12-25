"use client";

import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import {
  montantRemise,
  POURCENTAGES_REMISE,
  valeurRemise,
  type ChoixRemise,
  type Devise,
  type TypeRemise,
} from "@restoeat/shared";
import { Alerte, Bouton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { EmployeRemise } from "../actions";
import type { ProfilRemise, ReglagesRemise } from "../requetes";

/** Remise choisie : ce qui part en base, et de quoi l'afficher avant l'enregistrement. */
export interface RemiseChoisie {
  choix: ChoixRemise;
  libelle: string;
  type: TypeRemise;
  valeur: number;
}

export function remiseDuProfil(
  profil: ProfilRemise,
  devise: Devise,
  employe?: EmployeRemise,
): RemiseChoisie {
  const detail =
    profil.type === "pourcentage" ? ` (-${valeurRemise(profil.type, profil.valeur, devise)})` : "";
  return {
    choix: { profilId: profil.id, employeId: employe?.id ?? null },
    libelle: `Remise ${profil.nom}${detail}${employe ? ` · ${employe.nom}` : ""}`,
    type: profil.type,
    valeur: profil.valeur,
  };
}

const TOUCHE = cn(
  "flex min-h-14 flex-col items-center justify-center rounded-xl border border-bordure bg-surface px-3 py-2",
  "text-center text-base font-semibold hover:bg-surface-relief active:scale-[0.98]",
  "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
  "disabled:cursor-not-allowed disabled:opacity-60",
);

type Etape =
  | { nom: "remise" }
  | { nom: "motif"; pourcentage: number }
  | { nom: "employe"; profil: ProfilRemise };

/**
 * Choix d'une remise en deux touches au plus (R9.21) : un profil, ou un pourcentage puis son motif.
 * Profil employé : on touche ensuite le nom de l'employé.
 */
export function ChoixDeRemise({
  reglages,
  devise,
  produits,
  chargerEmployes,
  enCours = false,
  erreur,
  onChoisir,
}: {
  reglages: ReglagesRemise;
  devise: Devise;
  /** Prix des produits, hors livraison. */
  produits: number;
  chargerEmployes: () => Promise<EmployeRemise[]>;
  enCours?: boolean;
  erreur?: string | null;
  onChoisir: (remise: RemiseChoisie) => void;
}) {
  const [etape, setEtape] = useState<Etape>({ nom: "remise" });
  const [employes, setEmployes] = useState<EmployeRemise[] | "erreur" | null>(null);

  function ouvrirEmployes(profil: ProfilRemise) {
    setEtape({ nom: "employe", profil });
    setEmployes(null);
    chargerEmployes().then(setEmployes, () => setEmployes("erreur"));
  }

  const moins = (type: TypeRemise, valeur: number) =>
    `− ${valeurRemise("montant", montantRemise(produits, type, valeur), devise)}`;
  const retour = (titre: string) => (
    <div className="flex items-center gap-3">
      <Bouton variante="secondaire" onClick={() => setEtape({ nom: "remise" })} disabled={enCours}>
        <ArrowLeft className="size-5" aria-hidden />
        Retour
      </Bouton>
      <h3 className="min-w-0 flex-1 text-base font-bold">{titre}</h3>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      {erreur ? <Alerte ton="danger">{erreur}</Alerte> : null}
      {etape.nom === "remise" ? (
        <>
          {reglages.profils.length > 0 ? (
            <section aria-label="Remise par profil">
              <h3 className="mb-2 text-base font-bold">Profil du client</h3>
              <div className="grid grid-cols-2 gap-2">
                {reglages.profils.map((profil) => (
                  <button
                    key={profil.id}
                    type="button"
                    disabled={enCours}
                    className={TOUCHE}
                    onClick={() =>
                      profil.employe
                        ? ouvrirEmployes(profil)
                        : onChoisir(remiseDuProfil(profil, devise))
                    }
                  >
                    <span className="break-words">{profil.nom}</span>
                    <span className="text-sm text-marque">
                      -{valeurRemise(profil.type, profil.valeur, devise)}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ) : null}
          <section aria-label="Remise rapide">
            <h3 className="mb-2 text-base font-bold">Remise rapide</h3>
            {reglages.motifs.length > 0 ? (
              <div className="grid grid-cols-4 gap-2">
                {POURCENTAGES_REMISE.map((pourcentage) => (
                  <button
                    key={pourcentage}
                    type="button"
                    disabled={enCours}
                    className={cn(TOUCHE, "px-1 text-lg font-bold")}
                    onClick={() => setEtape({ nom: "motif", pourcentage })}
                  >
                    {pourcentage} %
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-sm text-texte-doux">
                Ajoutez d&apos;abord un motif dans Paramètres, bloc « Remise ».
              </p>
            )}
          </section>
        </>
      ) : null}
      {etape.nom === "motif" ? (
        <>
          {retour(`Remise de ${etape.pourcentage} % : pourquoi ?`)}
          <p className="text-sm text-texte-doux">{moins("pourcentage", etape.pourcentage)}</p>
          <div role="group" aria-label="Motif de la remise" className="grid grid-cols-2 gap-2">
            {reglages.motifs.map((motif) => (
              <button
                key={motif.id}
                type="button"
                disabled={enCours}
                className={TOUCHE}
                onClick={() =>
                  onChoisir({
                    choix: {
                      pourcentage: etape.pourcentage as (typeof POURCENTAGES_REMISE)[number],
                      motifId: motif.id,
                    },
                    libelle: `Remise (-${etape.pourcentage} %) · ${motif.libelle}`,
                    type: "pourcentage",
                    valeur: etape.pourcentage,
                  })
                }
              >
                {motif.libelle}
              </button>
            ))}
          </div>
        </>
      ) : null}
      {etape.nom === "employe" ? (
        <>
          {retour("Quel employé mange ?")}
          <p className="text-sm text-texte-doux">
            {moins(etape.profil.type, etape.profil.valeur)} · un seul repas par employé et par jour.
          </p>
          {employes === null ? <p role="status">Chargement…</p> : null}
          {employes === "erreur" ? (
            <Alerte ton="danger">L&apos;équipe n&apos;a pas pu être chargée. Réessayez.</Alerte>
          ) : null}
          {Array.isArray(employes) ? (
            <div role="group" aria-label="Employés" className="grid grid-cols-2 gap-2">
              {employes.map((employe) => (
                <button
                  key={employe.id}
                  type="button"
                  disabled={enCours || employe.repasPris}
                  className={TOUCHE}
                  onClick={() => onChoisir(remiseDuProfil(etape.profil, devise, employe))}
                >
                  <span className="break-words">{employe.nom}</span>
                  {employe.repasPris ? (
                    <span className="text-xs font-medium text-danger">
                      Déjà pris aujourd&apos;hui
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

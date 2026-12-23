"use client";

import { useState, useTransition } from "react";
import { X } from "lucide-react";
import {
  completerMontant,
  formaterMontantDeuxDecimales,
  montantDeuxDecimales,
  prixChoix,
  schemaLigneEtape,
  type Devise,
} from "@restoeat/shared";
import { RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import { Bouton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { EtatFormulaire } from "@/lib/formulaire";
import type { SaisieLigne } from "../compositions";
import type { ChoixEtape } from "../requetes";
import { VignetteArticle } from "./vignette-article";

const CHAMPS = [
  { cle: "prix", libelle: "Prix", mode: "decimal", aide: "Prix de l'article choisi" },
  {
    cle: "nombreSup",
    libelle: "NBRE SUP",
    mode: "numeric",
    aide: "Nombre maximum de suppléments",
  },
  { cle: "prixSup", libelle: "Prix Sup", mode: "decimal", aide: "Prix d'un supplément" },
  {
    cle: "quantiteSup",
    libelle: "QTE SUP",
    mode: "numeric",
    aide: "À partir de combien d'articles le Prix Sup s'ajoute (1 ou vide : dès le premier)",
  },
] as const;

function saisieInitiale(choix: ChoixEtape, devise: Devise): SaisieLigne {
  return {
    id: choix.id,
    prix: montantDeuxDecimales(choix.prixSupplement, devise),
    quantite: String(choix.quantiteIncluse),
    nombreSup: String(choix.quantiteMax - choix.quantiteIncluse),
    // Un choix d'avant les prix par ligne coûte le même prix à chaque unité.
    prixSup: montantDeuxDecimales(choix.prixQuantiteSup ?? choix.prixSupplement, devise),
    quantiteSup: String(choix.seuilSupplement ?? choix.quantiteIncluse + 1),
  };
}

/** Ce que la ligne donnera pour le client, en une phrase. */
function resume(saisie: SaisieLigne, devise: Devise): string | null {
  const analyse = schemaLigneEtape(devise).safeParse(saisie);
  if (!analyse.success) return null;
  const { prix, quantite, nombreSup, prixSup, quantiteSup } = analyse.data;
  const maximum = quantite + nombreSup;
  const premier = prixChoix(
    {
      prixSupplement: prix,
      quantiteMax: maximum,
      quantiteIncluse: quantite,
      prixQuantiteSup: prixSup,
      seuilSupplement: quantiteSup,
    },
    quantite,
  );
  const tarif = premier === 0 ? "Inclus" : formaterMontantDeuxDecimales(premier, devise);
  const base = quantite === 1 ? tarif : `${tarif} (quantité servie : ${quantite})`;
  if (nombreSup === 0) return `${base}, 1 seul possible.`;
  if (prixSup === 0 || quantiteSup > maximum) {
    return `${base}, jusqu'à ${maximum} sans payer plus.`;
  }
  return `${base}, puis + ${formaterMontantDeuxDecimales(prixSup, devise)} par unité à partir de ${Math.max(quantiteSup, quantite + 1)}, ${maximum} au maximum.`;
}

/** Lignes d'une étape : un article par ligne, avec Prix, NBRE SUP, Prix Sup et QTE SUP. La quantité servie est de 1. */
export function LignesEtape({
  titre,
  devise,
  choix,
  enregistrer,
  supprimer,
}: {
  titre: string;
  devise: Devise;
  choix: ChoixEtape[];
  enregistrer: (lignes: SaisieLigne[]) => Promise<EtatFormulaire>;
  supprimer: (choixId: string) => Promise<void>;
}) {
  // Seules les lignes modifiées sont gardées ici : un article ajouté entre-temps apparaît aussitôt.
  const [modifiees, setModifiees] = useState<Record<string, SaisieLigne>>({});
  const [etat, setEtat] = useState<EtatFormulaire>(null);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [enCours, demarrer] = useTransition();

  if (choix.length === 0) {
    return <p className="mt-3 text-sm text-texte-doux">Aucun article pour l&apos;instant.</p>;
  }

  const saisieDe = (ligne: ChoixEtape) => modifiees[ligne.id] ?? saisieInitiale(ligne, devise);

  function changer(ligne: ChoixEtape, cle: (typeof CHAMPS)[number]["cle"], valeur: string) {
    const saisie = { ...saisieDe(ligne), [cle]: valeur };
    setModifiees((actuelles) => ({ ...actuelles, [ligne.id]: saisie }));
    setErreurs((actuelles) => ({ ...actuelles, [`${ligne.id}.${cle}`]: "" }));
    setEtat(null);
  }

  function valider() {
    const lignes = choix.filter((ligne) => modifiees[ligne.id]).map(saisieDe);
    if (lignes.length === 0) return;
    demarrer(async () => {
      const resultat = await enregistrer(lignes);
      setEtat(resultat);
      if (resultat?.ok) {
        setModifiees({});
        setErreurs({});
        return;
      }
      // « 0.prix » désigne la première ligne envoyée.
      setErreurs(
        Object.fromEntries(
          Object.entries(resultat?.erreur?.champs ?? {}).map(([chemin, message]) => {
            const [rang, champ] = chemin.split(".");
            return [`${lignes[Number(rang)]?.id}.${champ}`, message];
          }),
        ),
      );
    });
  }

  const groupes = [...new Set(choix.map((ligne) => ligne.groupe))];
  return (
    <div className="@container mt-3 flex flex-col gap-3">
      {groupes.map((groupe) => (
        <div key={groupe ?? ""} className="flex flex-col gap-2">
          {groupe ? (
            <p className="text-xs font-semibold uppercase tracking-wide text-texte-doux">
              Groupe {groupe}
            </p>
          ) : null}
          <ul
            className="flex flex-col gap-2"
            aria-label={groupe ? `Articles de ${titre}, groupe ${groupe}` : `Choix de ${titre}`}
          >
            {choix
              .filter((ligne) => ligne.groupe === groupe)
              .map((ligne) => {
                const saisie = saisieDe(ligne);
                const messages = CHAMPS.map(({ cle }) => erreurs[`${ligne.id}.${cle}`]).filter(
                  Boolean,
                );
                return (
                  <li key={ligne.id} className="rounded-xl bg-surface-relief p-2">
                    <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)_minmax(0,3fr)_minmax(0,2fr)] items-end gap-1.5 @2xl:grid-cols-[minmax(8rem,1fr)_7rem_5rem_7rem_5rem_2rem] @2xl:gap-2">
                      <div className="col-span-3 flex min-w-0 items-center gap-2 @2xl:col-span-1 @2xl:self-center">
                        <VignetteArticle image={ligne.image} className="size-10 rounded-lg" />
                        <span className="min-w-0 break-words text-sm font-medium">{ligne.nom}</span>
                      </div>
                      <button
                        type="button"
                        disabled={enCours}
                        onClick={() => demarrer(() => supprimer(ligne.id))}
                        aria-label={`Supprimer le choix ${ligne.nom}`}
                        title="Retirer de l'étape"
                        className="flex size-9 items-center justify-center justify-self-end rounded-lg text-texte-doux hover:bg-surface hover:text-danger @2xl:order-last @2xl:size-8 @2xl:self-center"
                      >
                        <X className="size-4" aria-hidden />
                      </button>
                      {CHAMPS.map(({ cle, libelle, mode, aide }) => (
                        <label key={cle} className="flex min-w-0 flex-col gap-0.5" title={aide}>
                          <span className="whitespace-nowrap text-[0.65rem] font-medium text-texte-doux @2xl:text-xs">
                            {libelle}
                          </span>
                          <input
                            value={saisie[cle]}
                            inputMode={mode}
                            aria-label={`${libelle} de ${ligne.nom}`}
                            aria-invalid={erreurs[`${ligne.id}.${cle}`] ? true : undefined}
                            onFocus={(evenement) => evenement.target.select()}
                            onChange={(evenement) => changer(ligne, cle, evenement.target.value)}
                            onBlur={() => {
                              if (mode !== "decimal") return;
                              const complete = completerMontant(saisie[cle], devise, true);
                              if (complete !== saisie[cle]) changer(ligne, cle, complete);
                            }}
                            className={cn(
                              "h-10 w-full min-w-0 rounded-lg border border-bordure bg-surface px-1.5 text-right text-sm tabular-nums",
                              "focus:border-marque focus:outline-none focus:ring-4 focus:ring-focus",
                              erreurs[`${ligne.id}.${cle}`] && "border-danger",
                            )}
                          />
                        </label>
                      ))}
                    </div>
                    {messages.length > 0 ? (
                      <p className="mt-1 text-sm text-danger">{messages.join(" ")}</p>
                    ) : (
                      <p className="mt-1 text-xs text-texte-doux">{resume(saisie, devise)}</p>
                    )}
                  </li>
                );
              })}
          </ul>
        </div>
      ))}
      <RetourFormulaire etat={etat} />
      <div>
        <Bouton
          onClick={valider}
          enCours={enCours}
          disabled={Object.keys(modifiees).length === 0}
          aria-label={`Enregistrer les prix de ${titre}`}
        >
          Enregistrer les prix
        </Bouton>
      </div>
    </div>
  );
}

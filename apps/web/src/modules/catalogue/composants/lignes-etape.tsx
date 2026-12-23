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
import { cn } from "@/lib/cn";
import { erreurSimple, type EtatFormulaire } from "@/lib/formulaire";
import type { SaisieLigne } from "../compositions";
import type { ChoixEtape } from "../requetes";
import { VignetteArticle } from "./vignette-article";

const CHAMPS = [
  { cle: "prix", libelle: "Prix de base", mode: "decimal", aide: "Vide = inclus" },
  {
    cle: "prixSup",
    libelle: "Prix supplément",
    mode: "decimal",
    aide: "Prix de chaque unité en plus",
  },
  {
    cle: "nombreSup",
    libelle: "Nbre sup maxi",
    mode: "numeric",
    aide: "Maximum d'unités en plus",
  },
  {
    cle: "quantiteSup",
    libelle: "Qté ajout sup",
    mode: "numeric",
    aide: "Le supplément s'applique à partir de cette quantité",
  },
] as const;

type CleChamp = (typeof CHAMPS)[number]["cle"];

/** Prix à deux décimales ; une quantité vidée prend sa valeur de départ. */
function completer(cle: CleChamp, valeur: string, devise: Devise): string {
  if (cle === "prix" || cle === "prixSup") return completerMontant(valeur || "0", devise, true);
  if (cle === "nombreSup") return valeur.trim() || "0";
  return ["", "0"].includes(valeur.trim()) ? "1" : valeur.trim();
}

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

/** Lignes d'une étape : un article par ligne, avec Prix de base, Prix supplément, Nbre sup maxi et Qté ajout sup. La quantité servie est de 1. */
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
  // Ce qui a été tapé reste affiché ; un article ajouté entre-temps apparaît aussitôt.
  const [saisies, setSaisies] = useState<Record<string, SaisieLigne>>({});
  const [enregistrees, setEnregistrees] = useState<Record<string, SaisieLigne>>({});
  const [etat, setEtat] = useState<EtatFormulaire>(null);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [enCours, demarrer] = useTransition();

  if (choix.length === 0) {
    return <p className="mt-3 text-sm text-texte-doux">Aucun article pour l&apos;instant.</p>;
  }

  const saisieDe = (ligne: ChoixEtape) => saisies[ligne.id] ?? saisieInitiale(ligne, devise);

  function changer(ligne: ChoixEtape, cle: CleChamp, valeur: string) {
    setSaisies((actuelles) => ({
      ...actuelles,
      [ligne.id]: { ...saisieDe(ligne), [cle]: valeur },
    }));
    setErreurs((actuelles) => ({ ...actuelles, [`${ligne.id}.${cle}`]: "" }));
    setEtat(null);
  }

  /** En quittant un champ : la saisie est complétée, puis la ligne s'enregistre si elle a changé. */
  function quitter(ligne: ChoixEtape, cle: CleChamp) {
    const avant = saisieDe(ligne);
    const saisie = { ...avant, [cle]: completer(cle, avant[cle], devise) };
    if (saisie[cle] !== avant[cle]) {
      setSaisies((actuelles) => ({ ...actuelles, [ligne.id]: saisie }));
    }
    const reference = enregistrees[ligne.id] ?? saisieInitiale(ligne, devise);
    if (CHAMPS.every((champ) => saisie[champ.cle] === reference[champ.cle])) return;
    demarrer(async () => {
      const resultat = await enregistrer([saisie]).catch(() => null);
      setEtat(
        resultat ??
          erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Vérifiez internet."),
      );
      if (resultat?.ok) {
        setEnregistrees((actuelles) => ({ ...actuelles, [ligne.id]: saisie }));
      }
      // « 0.prix » désigne le prix de la ligne envoyée.
      const champs = Object.entries(resultat?.erreur?.champs ?? {});
      setErreurs((actuelles) => ({
        ...actuelles,
        ...Object.fromEntries(CHAMPS.map((champ) => [`${ligne.id}.${champ.cle}`, ""])),
        ...Object.fromEntries(
          champs.map(([chemin, message]) => [`${ligne.id}.${chemin.split(".")[1]}`, message]),
        ),
      }));
    });
  }

  const groupes = [...new Set(choix.map((ligne) => ligne.groupe))];
  return (
    <div className="@container mt-3 flex flex-col gap-3">
      {groupes.map((groupe) => (
        <div key={groupe ?? ""} className="flex flex-col gap-2">
          {groupe ? (
            <p className="w-fit rounded-lg bg-marque-doux px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-texte">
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
                    <div className="grid grid-cols-4 gap-x-3 gap-y-2 @2xl:grid-cols-[minmax(8rem,1fr)_7rem_7rem_7rem_7rem_2rem] @2xl:gap-2">
                      <div className="col-span-3 flex min-w-0 items-center gap-2 @2xl:col-span-1 @2xl:self-center">
                        <VignetteArticle image={ligne.image} className="size-10 rounded-lg" />
                        <span className="min-w-0 break-words text-sm font-medium">{ligne.nom}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => demarrer(() => supprimer(ligne.id))}
                        aria-label={`Supprimer le choix ${ligne.nom}`}
                        title="Retirer de l'étape"
                        className="flex size-9 items-center justify-center justify-self-end rounded-lg text-texte-doux hover:bg-surface hover:text-danger @2xl:order-last @2xl:size-8 @2xl:self-center"
                      >
                        <X className="size-4" aria-hidden />
                      </button>
                      {CHAMPS.map(({ cle, libelle, mode, aide }) => (
                        <label
                          key={cle}
                          className="col-span-2 flex min-w-0 flex-col gap-0.5 @2xl:col-span-1"
                        >
                          <span className="text-xs font-medium">{libelle}</span>
                          <input
                            value={saisie[cle]}
                            inputMode={mode}
                            aria-label={`${libelle} de ${ligne.nom}`}
                            aria-describedby={`aide-${cle}-${ligne.id}`}
                            aria-invalid={erreurs[`${ligne.id}.${cle}`] ? true : undefined}
                            onFocus={(evenement) => evenement.target.select()}
                            onChange={(evenement) => changer(ligne, cle, evenement.target.value)}
                            onBlur={() => quitter(ligne, cle)}
                            onKeyDown={(evenement) => {
                              if (evenement.key === "Enter") evenement.currentTarget.blur();
                            }}
                            className={cn(
                              "h-10 w-full min-w-0 rounded-lg border border-bordure bg-surface px-1.5 text-right text-sm tabular-nums",
                              "focus:border-marque focus:outline-none focus:ring-4 focus:ring-focus",
                              erreurs[`${ligne.id}.${cle}`] && "border-danger",
                            )}
                          />
                          <span
                            id={`aide-${cle}-${ligne.id}`}
                            className="text-[0.7rem] leading-tight text-texte-doux"
                          >
                            {aide}
                          </span>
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
      <p
        role="status"
        className={cn("text-sm text-texte-doux", !enCours && etat?.ok === false && "text-danger")}
      >
        {enCours
          ? "Enregistrement…"
          : etat?.ok
            ? etat.message
            : (etat?.erreur?.message ?? "Vos changements s'enregistrent tout seuls.")}
      </p>
    </div>
  );
}

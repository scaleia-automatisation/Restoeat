"use client";

import { useState } from "react";
import { analyserMontant, formaterMontant, montantPourSaisie, type Devise } from "@restoeat/shared";
import { Alerte, Bouton, Modale } from "@/components/ui";
import { ChampMontant } from "@/components/ui/champ-montant";
import { cn } from "@/lib/cn";

export interface MoyenCaisse {
  id: string;
  libelle: string;
  /** Espèces : la somme reçue peut dépasser le total, la différence est rendue. */
  rendu: boolean;
}

/** Paiement complet du panier (R9.18) : le moyen, la somme reçue en espèces, la monnaie à rendre. */
export function EncaisserPanier({
  total,
  devise,
  moyens,
  enCours,
  erreur,
  onEncaisser,
  onFermer,
}: {
  total: number;
  devise: Devise;
  moyens: MoyenCaisse[];
  enCours: boolean;
  erreur: string | null;
  onEncaisser: (moyenId: string, recu: number) => void;
  onFermer: () => void;
}) {
  const [moyenId, setMoyenId] = useState(moyens[0]?.id ?? "");
  const [saisie, setSaisie] = useState(() => montantPourSaisie(total, devise));
  const moyen = moyens.find((option) => option.id === moyenId);
  const recu = moyen?.rendu ? analyserMontant(saisie, devise) : total;
  const assez = recu !== null && recu >= total;

  return (
    <Modale
      ouverte
      titre="Encaisser la commande"
      complement={
        <span className="rounded-xl bg-marque px-3 py-1 text-xl font-bold text-sur-marque">
          {formaterMontant(total, devise)}
        </span>
      }
      onFermer={onFermer}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(evenement) => {
          evenement.preventDefault();
          if (moyen && assez && !enCours) onEncaisser(moyen.id, recu);
        }}
      >
        <fieldset className="grid grid-cols-2 gap-2">
          <legend className="mb-2 text-sm font-medium">Moyen de paiement</legend>
          {moyens.map((option) => (
            <label
              key={option.id}
              className={cn(
                "flex min-h-14 cursor-pointer items-center justify-center rounded-xl border px-3 text-center font-semibold has-focus-visible:ring-4 has-focus-visible:ring-focus",
                moyenId === option.id ? "border-marque bg-marque/10" : "border-bordure",
              )}
            >
              <input
                type="radio"
                name="moyen"
                value={option.id}
                checked={moyenId === option.id}
                onChange={() => setMoyenId(option.id)}
                className="sr-only"
              />
              {option.libelle}
            </label>
          ))}
        </fieldset>
        {moyen?.rendu ? (
          <>
            <ChampMontant
              libelle="Somme reçue"
              devise={devise}
              value={saisie}
              autoComplete="off"
              onFocus={(evenement) => evenement.target.select()}
              onChange={(evenement) => setSaisie(evenement.target.value)}
              erreur={
                recu === null
                  ? "Montant invalide."
                  : assez
                    ? undefined
                    : `Il manque ${formaterMontant(total - recu, devise)}. Pour un paiement en plusieurs fois, validez la commande puis encaissez-la depuis sa fiche.`
              }
            />
            {assez && recu > total ? (
              <p className="flex items-center justify-between rounded-xl bg-surface-relief px-4 py-3 text-lg font-bold">
                <span>Monnaie à rendre</span>
                <span data-testid="monnaie-a-rendre">{formaterMontant(recu - total, devise)}</span>
              </p>
            ) : null}
          </>
        ) : null}
        {erreur ? <Alerte ton="danger">{erreur}</Alerte> : null}
        <Bouton
          type="submit"
          enCours={enCours}
          disabled={!moyen || !assez}
          className="h-14 text-lg"
        >
          Encaisser {formaterMontant(total, devise)}
        </Bouton>
      </form>
    </Modale>
  );
}

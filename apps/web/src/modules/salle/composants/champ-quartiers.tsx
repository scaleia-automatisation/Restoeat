"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { ChevronDown, Plus } from "lucide-react";
import {
  analyserMontant,
  completerMontant,
  DEVISES,
  montantPourSaisie,
  type Devise,
} from "@restoeat/shared";
import { Bouton, Champ } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  chercherQuartiers,
  libellePrixLivraison,
  texteComparable,
  trierQuartiers,
} from "@/modules/lieux/quartiers";
import type { QuartierReglage } from "@/modules/lieux/requetes";

interface Ligne {
  /** Vide : quartier ajouté à l'écran, pas encore enregistré. */
  id: string;
  nom: string;
  coche: boolean;
  prix: string;
}

/** Quartiers cochés envoyés avec le formulaire, et repris tels quels après une erreur. */
type Envoi = { id?: string; nom: string; prix: string }[];

function lignesInitiales(
  quartiers: QuartierReglage[],
  devise: Devise,
  saisie: string | undefined,
): Ligne[] {
  const lignes = quartiers.map((quartier) => ({
    id: quartier.id,
    nom: quartier.nom,
    coche: quartier.prix !== null,
    prix: quartier.prix === null ? "" : montantPourSaisie(quartier.prix, devise),
  }));
  if (saisie === undefined) return lignes;
  const envoi = JSON.parse(saisie) as Envoi;
  return [
    ...lignes.map((ligne) => {
      const envoye = envoi.find((quartier) => quartier.id === ligne.id);
      return { ...ligne, coche: Boolean(envoye), prix: envoye?.prix ?? ligne.prix };
    }),
    ...envoi
      .filter((quartier) => !quartier.id)
      .map((quartier) => ({ id: "", nom: quartier.nom, coche: true, prix: quartier.prix })),
  ];
}

/** Liste déroulante à choix multiples : les quartiers livrés et le prix de chacun (R17.21). */
export function ChampQuartiers({
  quartiers,
  devise,
  ville,
  saisie,
  erreur,
  prixPropose,
  ancienneZone,
}: {
  quartiers: QuartierReglage[];
  devise: Devise;
  ville: string;
  /** Valeur envoyée avant une erreur de saisie. */
  saisie?: string;
  erreur?: string;
  /** Prix mis d'avance quand on coche un quartier. */
  prixPropose: () => string;
  /** Texte libre d'avant, montré aux clients tant qu'aucun quartier n'est coché. */
  ancienneZone: string;
}) {
  const id = useId();
  const [lignes, setLignes] = useState(() => lignesInitiales(quartiers, devise, saisie));
  const [ouvert, setOuvert] = useState(Boolean(erreur));
  const [recherche, setRecherche] = useState("");
  const symbole = DEVISES[devise].symbole;

  const coches = trierQuartiers(lignes.filter((ligne) => ligne.coche));
  const visibles = trierQuartiers(chercherQuartiers(lignes, recherche));
  const nouveau = recherche.trim().replace(/\s+/g, " ");
  const ajoutable =
    nouveau.length >= 2 &&
    nouveau.length <= 60 &&
    !lignes.some((ligne) => texteComparable(ligne.nom) === texteComparable(nouveau));
  const envoi: Envoi = coches.map(({ id: quartier, nom, prix }) =>
    quartier ? { id: quartier, nom, prix } : { nom, prix },
  );

  function changer(nom: string, valeurs: Partial<Ligne>) {
    setLignes((actuelles) =>
      actuelles.map((ligne) => (ligne.nom === nom ? { ...ligne, ...valeurs } : ligne)),
    );
  }

  function ajouter() {
    if (!ajoutable) return;
    setLignes((actuelles) => [
      ...actuelles,
      { id: "", nom: nouveau, coche: true, prix: prixPropose() },
    ]);
    setRecherche("");
  }

  /** « Entrée » dans la liste n'envoie pas tout le formulaire. */
  function sansEnvoi(evenement: KeyboardEvent, action?: () => void) {
    if (evenement.key !== "Enter") return;
    evenement.preventDefault();
    action?.();
  }

  function resumePrix(prix: string) {
    const montant = analyserMontant(prix, devise);
    return montant === null ? "prix à indiquer" : libellePrixLivraison(montant, devise);
  }

  return (
    <div className="flex w-full flex-col gap-2">
      <input type="hidden" name="quartiers" value={JSON.stringify(envoi)} />
      <span id={`${id}-libelle`} className="text-sm font-medium text-texte">
        Quartiers livrés à {ville}
      </span>
      <button
        type="button"
        id={`${id}-bouton`}
        aria-labelledby={`${id}-libelle ${id}-bouton`}
        aria-expanded={ouvert}
        aria-controls={`${id}-liste`}
        onClick={() => setOuvert(!ouvert)}
        className={cn(
          "flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-bordure bg-surface px-3.5 text-left text-base",
          "focus-visible:border-marque focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
          erreur && "border-danger",
        )}
      >
        {coches.length === 0
          ? "Choisir les quartiers"
          : `${coches.length} quartier${coches.length > 1 ? "s" : ""} livré${coches.length > 1 ? "s" : ""}`}
        <ChevronDown
          className={cn("size-5 shrink-0 transition", ouvert && "rotate-180")}
          aria-hidden
        />
      </button>
      {erreur ? <p className="text-sm text-danger">{erreur}</p> : null}

      {ouvert ? (
        <div
          id={`${id}-liste`}
          className="flex flex-col gap-3 rounded-xl border border-bordure p-3"
        >
          <Champ
            libelle="Chercher ou ajouter un quartier"
            type="search"
            value={recherche}
            maxLength={60}
            autoComplete="off"
            onChange={(evenement) => setRecherche(evenement.target.value)}
            onKeyDown={(evenement) => sansEnvoi(evenement, ajouter)}
          />
          {ajoutable ? (
            <Bouton type="button" variante="secondaire" onClick={ajouter} className="self-start">
              <Plus className="size-4" aria-hidden />
              Ajouter « {nouveau} »
            </Bouton>
          ) : null}
          <ul
            className="grid max-h-96 gap-x-6 overflow-y-auto sm:grid-cols-2"
            aria-label="Quartiers de la ville"
          >
            {visibles.map((ligne) => (
              <li
                key={ligne.nom}
                className="flex min-h-14 items-center gap-3 border-b border-bordure py-1.5 pr-1"
              >
                <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={ligne.coche}
                    onChange={(evenement) =>
                      changer(ligne.nom, {
                        coche: evenement.target.checked,
                        prix: ligne.prix || prixPropose(),
                      })
                    }
                    onKeyDown={(evenement) => sansEnvoi(evenement)}
                    className="size-5 shrink-0"
                  />
                  <span className="min-w-0 break-words font-medium">{ligne.nom}</span>
                </label>
                {ligne.coche ? (
                  <span className="flex shrink-0 items-center gap-1.5 text-sm">
                    <input
                      inputMode="decimal"
                      aria-label={`Prix de livraison pour ${ligne.nom} (${symbole})`}
                      placeholder="Prix"
                      value={ligne.prix}
                      maxLength={12}
                      autoComplete="off"
                      onChange={(evenement) => changer(ligne.nom, { prix: evenement.target.value })}
                      onBlur={(evenement) =>
                        changer(ligne.nom, {
                          prix: completerMontant(evenement.target.value, devise),
                        })
                      }
                      onKeyDown={(evenement) => sansEnvoi(evenement)}
                      className={cn(
                        "h-11 w-24 rounded-xl border border-bordure bg-surface px-2 text-right text-base",
                        "focus:border-marque focus:outline-none focus:ring-2 focus:ring-focus",
                        analyserMontant(ligne.prix, devise) === null && "border-danger",
                      )}
                    />
                    {symbole}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="text-sm text-texte-doux">
            Cochez les quartiers où vous livrez et indiquez le prix de chacun (0 : gratuit). Un
            quartier manque ? Écrivez son nom puis ajoutez-le.
          </p>
          <Bouton
            type="button"
            variante="secondaire"
            onClick={() => setOuvert(false)}
            className="self-end"
          >
            Fermer la liste
          </Bouton>
        </div>
      ) : null}

      {!ouvert && coches.length > 0 ? (
        <ul className="flex flex-wrap gap-2 text-sm" aria-label="Quartiers cochés">
          {coches.map((ligne) => (
            <li key={ligne.nom} className="rounded-lg bg-surface-relief px-2.5 py-1">
              <span className="font-medium">{ligne.nom}</span> · {resumePrix(ligne.prix)}
            </li>
          ))}
        </ul>
      ) : null}
      {coches.length === 0 ? (
        <p className="text-sm text-texte-doux">
          {ancienneZone
            ? `Tant qu'aucun quartier n'est coché, les clients voient « ${ancienneZone} » et paient les frais uniques.`
            : "Tant qu'aucun quartier n'est coché, les clients paient les frais uniques."}
        </p>
      ) : null}
    </div>
  );
}

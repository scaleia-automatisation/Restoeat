"use client";

import { useState } from "react";
import {
  formaterMontant,
  prixUnitaire,
  verifierSelection,
  type ChoixSelectionne,
  type Devise,
} from "@restoeat/shared";
import { Bouton, Champ, Modale } from "@/components/ui";
import type { ProduitCaisse } from "../requetes";

export interface LignePanier {
  cleLocale: string;
  produitId: string;
  varianteId: string | null;
  quantite: number;
  instructions: string;
  options: ChoixSelectionne[];
  nom: string;
  details: string[];
  prixUnitaire: number;
}

/** Fenêtre de composition : variante, choix de chaque étape, quantité et instructions. */
export function ComposerProduit({
  produit,
  devise,
  onAjouter,
  onFermer,
}: {
  produit: ProduitCaisse;
  devise: Devise;
  onAjouter: (ligne: Omit<LignePanier, "cleLocale">) => void;
  onFermer: () => void;
}) {
  const [varianteId, setVarianteId] = useState<string | null>(
    produit.variantes.find((variante) => variante.disponible)?.id ?? null,
  );
  const [selection, setSelection] = useState<ChoixSelectionne[]>([]);
  const [quantite, setQuantite] = useState(1);
  const [instructions, setInstructions] = useState("");
  const [tente, setTente] = useState(false);

  const variante = produit.variantes.find((candidat) => candidat.id === varianteId) ?? null;
  const problemes = verifierSelection(produit.etapes, selection);
  const prix = prixUnitaire(produit.prix, variante?.prix ?? null, produit.etapes, selection);

  function quantiteDe(choixId: string) {
    return selection.find((choix) => choix.choixId === choixId)?.quantite ?? 0;
  }

  function changer(etapeId: string, choixId: string, nouvelle: number, unique: boolean) {
    const etape = produit.etapes.find((candidat) => candidat.id === etapeId);
    const idsEtape = new Set(etape?.choix.map((choix) => choix.id));
    setSelection((actuelle) => {
      // Étape à choix unique : choisir un choix remplace le précédent.
      const base = unique
        ? actuelle.filter((choix) => !idsEtape.has(choix.choixId))
        : actuelle.filter((choix) => choix.choixId !== choixId);
      return nouvelle > 0 ? [...base, { choixId, quantite: nouvelle }] : base;
    });
  }

  function ajouter() {
    setTente(true);
    if (problemes.length > 0) return;
    const nomsChoix = new Map(
      produit.etapes.flatMap((etape) => etape.choix.map((choix) => [choix.id, choix.nom] as const)),
    );
    onAjouter({
      produitId: produit.id,
      varianteId,
      quantite,
      instructions: instructions.trim(),
      options: selection,
      nom: variante ? `${produit.nom} · ${variante.nom}` : produit.nom,
      details: [
        ...selection.map(
          (choix) =>
            `${choix.quantite > 1 ? `${choix.quantite} × ` : ""}${nomsChoix.get(choix.choixId) ?? ""}`,
        ),
        ...(instructions.trim() ? [instructions.trim()] : []),
      ],
      prixUnitaire: prix,
    });
  }

  return (
    <Modale
      ouverte
      titre={produit.nom}
      onFermer={onFermer}
      actions={
        <Bouton type="button" onClick={ajouter} className="w-full">
          Ajouter au panier · {formaterMontant(prix * quantite, devise)}
        </Bouton>
      }
    >
      <div className="flex max-h-[60vh] flex-col gap-5 overflow-y-auto">
        {produit.variantes.length > 0 ? (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 font-semibold">Taille ou variante</legend>
            <label className="flex items-center justify-between gap-2 rounded-xl border border-bordure px-3 py-2">
              <span className="flex items-center gap-2">
                <input
                  type="radio"
                  name="variante"
                  checked={varianteId === null}
                  onChange={() => setVarianteId(null)}
                  className="size-4"
                />
                Classique
              </span>
              <span className="text-sm text-texte-doux">
                {formaterMontant(produit.prix, devise)}
              </span>
            </label>
            {produit.variantes.map((option) => (
              <label
                key={option.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-bordure px-3 py-2"
              >
                <span className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="variante"
                    checked={varianteId === option.id}
                    disabled={!option.disponible}
                    onChange={() => setVarianteId(option.id)}
                    className="size-4"
                  />
                  {option.nom}
                  {option.disponible ? null : <span className="text-xs text-danger">épuisé</span>}
                </span>
                <span className="text-sm text-texte-doux">
                  {formaterMontant(option.prix, devise)}
                </span>
              </label>
            ))}
          </fieldset>
        ) : null}

        {produit.etapes.map((etape) => {
          const unique = etape.choixMax === 1;
          const erreur = tente
            ? problemes.find((probleme) => probleme.etapeId === etape.id)?.message
            : undefined;
          return (
            <fieldset key={etape.id} className="flex flex-col gap-2" aria-label={etape.titre}>
              <legend className="mb-1 font-semibold">
                {etape.titre}{" "}
                <span className="text-sm font-normal text-texte-doux">
                  {etape.obligatoire ? "obligatoire" : "facultatif"}
                  {etape.choixMax !== null && etape.choixMax > 1
                    ? ` · ${etape.choixMax} au maximum`
                    : ""}
                </span>
              </legend>
              {etape.choix.map((choix) => {
                const nombre = quantiteDe(choix.id);
                return (
                  <div
                    key={choix.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-bordure px-3 py-2"
                  >
                    <label className="flex flex-1 items-center gap-2">
                      <input
                        type={unique ? "radio" : "checkbox"}
                        name={`etape-${etape.id}`}
                        checked={nombre > 0}
                        disabled={!choix.disponible}
                        onChange={(evenement) =>
                          changer(etape.id, choix.id, evenement.target.checked ? 1 : 0, unique)
                        }
                        className="size-4"
                      />
                      {choix.nom}
                      {choix.disponible ? null : (
                        <span className="text-xs text-danger">épuisé</span>
                      )}
                    </label>
                    <span className="flex items-center gap-2 text-sm text-texte-doux">
                      {choix.prixSupplement > 0
                        ? `+ ${formaterMontant(choix.prixSupplement, devise)}`
                        : null}
                      {choix.quantiteMax > 1 && nombre > 0 ? (
                        <span className="flex items-center gap-1">
                          <button
                            type="button"
                            className="size-8 rounded-lg border border-bordure"
                            aria-label={`Moins de ${choix.nom}`}
                            onClick={() => changer(etape.id, choix.id, nombre - 1, unique)}
                          >
                            −
                          </button>
                          <span className="w-5 text-center font-semibold text-texte">{nombre}</span>
                          <button
                            type="button"
                            className="size-8 rounded-lg border border-bordure disabled:opacity-30"
                            aria-label={`Plus de ${choix.nom}`}
                            disabled={nombre >= choix.quantiteMax}
                            onClick={() => changer(etape.id, choix.id, nombre + 1, unique)}
                          >
                            +
                          </button>
                        </span>
                      ) : null}
                    </span>
                  </div>
                );
              })}
              {erreur ? <p className="text-sm text-danger">{erreur}</p> : null}
            </fieldset>
          );
        })}

        <Champ
          libelle="Instructions"
          placeholder="Sans oignon, bien cuit…"
          value={instructions}
          maxLength={200}
          onChange={(evenement) => setInstructions(evenement.target.value)}
        />
        <div className="flex items-center gap-3">
          <span className="font-semibold">Quantité</span>
          <button
            type="button"
            className="size-10 rounded-xl border border-bordure text-lg"
            aria-label="Diminuer la quantité"
            onClick={() => setQuantite((actuelle) => Math.max(1, actuelle - 1))}
          >
            −
          </button>
          <span className="w-8 text-center text-lg font-bold" aria-live="polite">
            {quantite}
          </span>
          <button
            type="button"
            className="size-10 rounded-xl border border-bordure text-lg"
            aria-label="Augmenter la quantité"
            onClick={() => setQuantite((actuelle) => Math.min(99, actuelle + 1))}
          >
            +
          </button>
        </div>
      </div>
    </Modale>
  );
}

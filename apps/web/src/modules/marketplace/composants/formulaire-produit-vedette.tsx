"use client";

import { useActionState } from "react";
import { formaterMontant, type Devise } from "@restoeat/shared";
import { Bouton } from "@/components/ui";
import { RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";

export interface ProduitPropose {
  id: string;
  nom: string;
  prix: number;
  /** Adresse publique de la photo, ou null. */
  image: string | null;
}

/**
 * Choix du produit vedette montré dans la bannière « Les plats à la une » quand le restaurant
 * est à la une : un produit de la carte en ligne, ou le choix automatique.
 */
export function FormulaireProduitVedette({
  action: actionServeur,
  produits,
  choisi,
  devise,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  produits: ProduitPropose[];
  choisi: string | null;
  devise: Devise;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  const saisie = etat && !etat.ok ? etat.valeurs?.produit_vedette : undefined;
  const valeur = saisie ?? choisi ?? "";
  return (
    <form action={action} className="flex flex-col gap-4" noValidate aria-label="Produit vedette">
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">Produit vedette</legend>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <li>
            <label className="flex h-full cursor-pointer items-center gap-3 rounded-xl border border-bordure p-2 has-[:checked]:border-marque has-[:checked]:ring-2 has-[:checked]:ring-focus">
              <input
                type="radio"
                name="produit_vedette"
                value=""
                defaultChecked={valeur === ""}
                className="size-4"
              />
              <span className="flex flex-col text-sm">
                <span className="font-medium">Automatique</span>
                <span className="text-texte-doux">Premier produit en ligne avec photo</span>
              </span>
            </label>
          </li>
          {produits.map((produit) => (
            <li key={produit.id}>
              <label className="flex h-full cursor-pointer items-center gap-3 rounded-xl border border-bordure p-2 has-[:checked]:border-marque has-[:checked]:ring-2 has-[:checked]:ring-focus">
                <input
                  type="radio"
                  name="produit_vedette"
                  value={produit.id}
                  defaultChecked={valeur === produit.id}
                  className="size-4"
                />
                <span className="size-12 shrink-0 overflow-hidden rounded-lg bg-surface-relief">
                  {produit.image ? (
                    // eslint-disable-next-line @next/next/no-img-element -- image publique du stockage Supabase
                    <img
                      src={produit.image}
                      alt=""
                      loading="lazy"
                      className="size-12 object-cover"
                    />
                  ) : null}
                </span>
                <span className="flex min-w-0 flex-col text-sm">
                  <span className="truncate font-medium">{produit.nom}</span>
                  <span className="text-texte-doux">
                    {formaterMontant(produit.prix, devise)}
                    {produit.image ? "" : " · sans photo"}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <RetourFormulaire etat={etat} />
      <div>
        <Bouton type="submit" enCours={enCours}>
          Enregistrer le produit vedette
        </Bouton>
      </div>
    </form>
  );
}

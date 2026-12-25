"use client";

import { useActionState, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Bouton } from "@/components/ui";
import {
  StatutEnregistrement,
  useEnregistrementAuto,
} from "@/components/formulaire/enregistrement-auto";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";
import { OPTION_TEMPS_PAR_DEFAUT, optionsTemps } from "@/lib/options-nombre";
import { HorairesCategorie, type Creneau } from "./horaires-categorie";
import { ImageCategorie } from "./image-categorie";

type Action = (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;

/**
 * Une catégorie : image, nom, temps de préparation, activation, ordre, horaires et suppression.
 * Le nom, le temps et l'activation s'enregistrent tout seuls.
 */
export function LigneCategorie({
  categorie,
  image,
  nombreProduits,
  creneaux,
  fermee,
  enregistrer,
  enregistrerHoraires,
  modifierImage,
  supprimer,
  monter,
  descendre,
}: {
  categorie: { nom: string; tempsPreparation: number | null; actif: boolean };
  image: string | null;
  nombreProduits: number;
  /** Horaires d'ouverture ; aucun : toujours ouverte. */
  creneaux: Creneau[];
  /** Fermée en ce moment par ses horaires. */
  fermee: boolean;
  enregistrer: Action;
  enregistrerHoraires: (creneaux: Creneau[]) => Promise<EtatFormulaire>;
  modifierImage: (formData: FormData) => Promise<EtatFormulaire>;
  supprimer: () => Promise<EtatFormulaire>;
  monter: () => Promise<void>;
  descendre: () => Promise<void>;
}) {
  const { proprietes, ...enregistrement } = useEnregistrementAuto(enregistrer);
  const { etat } = enregistrement;
  const [depart] = useState(categorie);
  const [etatSuppression, actionSuppression, enCoursSuppression] = useActionState(supprimer, null);
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-bordure p-3">
      <RetourFormulaire etat={etat?.ok ? null : etat} />
      <RetourFormulaire etat={etatSuppression?.ok ? null : etatSuppression} />
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-col">
          <form action={monter}>
            <button
              type="submit"
              className="rounded p-1 text-texte-doux hover:bg-surface-relief"
              aria-label={`Monter ${categorie.nom}`}
            >
              <ArrowUp className="size-4" aria-hidden />
            </button>
          </form>
          <form action={descendre}>
            <button
              type="submit"
              className="rounded p-1 text-texte-doux hover:bg-surface-relief"
              aria-label={`Descendre ${categorie.nom}`}
            >
              <ArrowDown className="size-4" aria-hidden />
            </button>
          </form>
        </div>
        <ImageCategorie nom={categorie.nom} image={image} modifier={modifierImage} />
        <form {...proprietes} className="flex flex-1 flex-wrap items-center gap-2">
          <input type="hidden" name="description" value="" />
          <input
            name="nom"
            aria-label={`Nom de la catégorie ${categorie.nom}`}
            defaultValue={depart.nom}
            aria-invalid={erreurChamp(etat, "nom") ? true : undefined}
            className="h-9 min-w-40 flex-1 rounded-lg border border-bordure bg-surface px-2 text-sm"
          />
          <select
            name="tempsPreparation"
            aria-label={`Temps de préparation de ${categorie.nom}`}
            defaultValue={depart.tempsPreparation ?? ""}
            className="h-9 rounded-lg border border-bordure bg-surface px-2 text-sm"
          >
            {[OPTION_TEMPS_PAR_DEFAUT, ...optionsTemps(depart.tempsPreparation)].map((option) => (
              <option key={option.valeur} value={option.valeur}>
                {option.libelle}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1 text-sm">
            <input type="checkbox" name="actif" defaultChecked={depart.actif} className="size-4" />
            Active
          </label>
          <StatutEnregistrement {...enregistrement} discret />
        </form>
        <span className="text-xs text-texte-doux">
          {nombreProduits} produit{nombreProduits > 1 ? "s" : ""}
        </span>
        <form action={actionSuppression}>
          <Bouton
            type="submit"
            variante="fantome"
            taille="petite"
            enCours={enCoursSuppression}
            aria-label={`Supprimer ${categorie.nom}`}
          >
            Supprimer
          </Bouton>
        </form>
      </div>
      {nombreProduits === 0 && categorie.actif ? (
        <p className="text-xs text-texte-doux">
          Sans produit, cette catégorie n&apos;apparaît ni à la caisse, ni à la borne, ni sur le
          menu en ligne. Ajoutez-y un produit pour la voir.
        </p>
      ) : null}
      <HorairesCategorie
        nom={categorie.nom}
        creneaux={creneaux}
        fermee={fermee}
        enregistrer={enregistrerHoraires}
      />
    </li>
  );
}

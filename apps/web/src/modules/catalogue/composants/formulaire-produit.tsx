"use client";

import { useActionState, useId } from "react";
import { Square, SquareCheckBig } from "lucide-react";
import { ChampPhoto } from "@/components/formulaire/champ-photo";
import { DEVISES, type Devise } from "@restoeat/shared";
import { Badge, Bouton, Carte, Champ, ChampMontant, Selection } from "@/components/ui";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import type { EtatFormulaire } from "@/lib/formulaire";
import { OPTION_TEMPS_PAR_DEFAUT, optionsTemps } from "@/lib/options-nombre";
import { CaseACocher } from "./case-a-cocher";
import { CasesAllergenes } from "./cases-allergenes";

export interface ValeursProduit {
  nom: string;
  description: string;
  composition: string;
  categorieId: string;
  prix: string;
  tvaSurPlace: string;
  tvaEmporter: string;
  tempsPreparation: string;
  allergenes: string;
  actif: boolean;
  imprimeEtiquette: boolean;
}

export function FormulaireProduit({
  action: actionServeur,
  initial,
  categories,
  devise,
  imageActuelle,
  titre,
  enLigne,
}: {
  action: (etat: EtatFormulaire, formData: FormData) => Promise<EtatFormulaire>;
  initial: ValeursProduit;
  categories: { valeur: string; libelle: string }[];
  devise: Devise;
  imageActuelle: string | null;
  titre: string;
  /** Visible sur la marketplace ; null pour un produit pas encore créé. */
  enLigne: boolean | null;
}) {
  const [etat, action, enCours] = useActionState(actionServeur, null);
  const saisies = etat?.valeurs;
  // Après une erreur, les cases reprennent ce qui avait été coché.
  const coche = (champ: keyof ValeursProduit) =>
    saisies ? saisies[champ] === "on" : (initial[champ] as boolean);
  const nouveau = enLigne === null;
  const idFormulaire = useId();
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h1 className="min-w-0 break-words text-2xl font-bold">{titre}</h1>
          {nouveau ? null : enLigne ? (
            <Badge ton="succes">En ligne</Badge>
          ) : (
            <Badge>Pas en ligne</Badge>
          )}
        </div>
        {/* La touche Entrée utilise le premier bouton du formulaire : elle enregistre, sans publier ni retirer. */}
        <button type="submit" form={idFormulaire} hidden disabled={enCours} />
        {/* Les deux envoient tout le formulaire : le produit est enregistré en même temps. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {enLigne ? (
            <button
              type="submit"
              form={idFormulaire}
              name="miseEnLigne"
              value="non"
              disabled={enCours}
              className="min-h-11 text-sm text-texte-doux underline underline-offset-4 hover:text-texte disabled:opacity-50"
            >
              Retirer de la marketplace
            </button>
          ) : null}
          <Bouton
            type="submit"
            form={idFormulaire}
            name="miseEnLigne"
            value="oui"
            enCours={enCours}
          >
            {/* Case cochée : le produit est en ligne ; case vide : il ne l'est pas encore. */}
            {enCours ? null : enLigne ? (
              <SquareCheckBig className="size-5" aria-hidden />
            ) : (
              <Square className="size-5" aria-hidden />
            )}
            Mettre en ligne
          </Bouton>
        </div>
      </div>
      <Carte>
        <form
          id={idFormulaire}
          action={action}
          className="flex flex-col gap-5"
          noValidate
          aria-label="Produit"
          // Après chaque envoi, le formulaire est recréé avec les valeurs saisies : React remet
          // sinon les listes déroulantes à leur valeur d'origine.
          key={saisies ? JSON.stringify(saisies) : "initial"}
        >
          <RetourFormulaire etat={etat} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Champ
              libelle="Nom du produit"
              name="nom"
              defaultValue={saisies?.nom ?? initial.nom}
              erreur={erreurChamp(etat, "nom")}
            />
            <Selection
              libelle="Catégorie"
              name="categorieId"
              options={[{ valeur: "", libelle: "Sans catégorie" }, ...categories]}
              defaultValue={saisies?.categorieId ?? initial.categorieId}
              erreur={erreurChamp(etat, "categorieId")}
            />
            <ChampMontant
              libelle={`Prix TTC (${DEVISES[devise].symbole})`}
              name="prix"
              devise={devise}
              aide="0 si le produit est offert."
              defaultValue={saisies?.prix ?? initial.prix}
              erreur={erreurChamp(etat, "prix")}
            />
            <Selection
              libelle="Temps de préparation"
              name="tempsPreparation"
              aide="« Par défaut » reprend celui de la catégorie."
              options={[
                OPTION_TEMPS_PAR_DEFAUT,
                ...optionsTemps(initial.tempsPreparation, saisies?.tempsPreparation),
              ]}
              defaultValue={saisies?.tempsPreparation ?? initial.tempsPreparation}
              erreur={erreurChamp(etat, "tempsPreparation")}
            />
            <Champ
              libelle="TVA sur place (%)"
              name="tvaSurPlace"
              inputMode="decimal"
              defaultValue={saisies?.tvaSurPlace ?? initial.tvaSurPlace}
              erreur={erreurChamp(etat, "tvaSurPlace")}
            />
            <Champ
              libelle="TVA à emporter (%)"
              name="tvaEmporter"
              inputMode="decimal"
              defaultValue={saisies?.tvaEmporter ?? initial.tvaEmporter}
              erreur={erreurChamp(etat, "tvaEmporter")}
            />
          </div>
          <p className="-mt-2 text-sm text-texte-doux">
            Les taux proposés sont un point de départ : faites-les confirmer par votre comptable.
          </p>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="description-produit" className="text-sm font-medium">
              Description
            </label>
            <textarea
              id="description-produit"
              name="description"
              rows={3}
              defaultValue={saisies?.description ?? initial.description}
              className="rounded-xl border border-bordure bg-surface px-3.5 py-2 text-base"
            />
            {erreurChamp(etat, "description") ? (
              <p className="text-sm text-danger">{erreurChamp(etat, "description")}</p>
            ) : null}
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="composition-produit" className="text-sm font-medium">
              Composition
            </label>
            <textarea
              id="composition-produit"
              name="composition"
              rows={2}
              maxLength={500}
              aria-describedby="aide-composition-produit"
              defaultValue={saisies?.composition ?? initial.composition}
              className="rounded-xl border border-bordure bg-surface px-3.5 py-2 text-base"
            />
            <p id="aide-composition-produit" className="text-sm text-texte-doux">
              Facultatif. Le client la voit sous le nom du produit quand il commande, par exemple :
              pain, steak, cheddar, salade.
            </p>
            {erreurChamp(etat, "composition") ? (
              <p className="text-sm text-danger">{erreurChamp(etat, "composition")}</p>
            ) : null}
          </div>
          <CasesAllergenes
            coches={(saisies?.allergenes ?? initial.allergenes).split(",")}
            erreur={erreurChamp(etat, "allergenes")}
          />
          <div className="flex flex-col gap-2">
            <ChampPhoto
              libelle={imageActuelle ? "Remplacer la photo" : "Photo"}
              name="image"
              actuelle={imageActuelle}
              erreur={erreurChamp(etat, "image")}
            />
            {imageActuelle ? <CaseACocher libelle="Retirer la photo" name="retirerImage" /> : null}
          </div>
          <div className="flex flex-col gap-3">
            <CaseACocher
              libelle="Disponible à la vente"
              aide="Décochez pour masquer le produit partout : caisse, borne et marketplace."
              name="actif"
              defaultChecked={coche("actif")}
            />
            <CaseACocher
              libelle="Imprimer une étiquette"
              name="imprimeEtiquette"
              defaultChecked={coche("imprimeEtiquette")}
            />
          </div>
          <div className="flex flex-col items-start gap-2">
            <Bouton type="submit" enCours={enCours}>
              {nouveau ? "Créer le produit" : "Enregistrer le produit"}
            </Bouton>
            <p className="text-sm text-texte-doux">
              {enLigne
                ? "Vos changements s'affichent à la caisse, sur la borne et sur la marketplace."
                : "Le produit s'affiche à la caisse et sur la borne. Avec « Mettre en ligne », en haut, il s'affiche aussi sur la marketplace."}
            </p>
          </div>
        </form>
      </Carte>
    </>
  );
}

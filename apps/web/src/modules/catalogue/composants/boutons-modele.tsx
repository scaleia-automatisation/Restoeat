"use client";

import { useState, useTransition } from "react";
import { BookmarkPlus, Download, Lock } from "lucide-react";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import { Alerte, Badge, Bouton, Champ, Modale } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { EtatFormulaire } from "@/lib/formulaire";
import { enregistrerModele, importerModele } from "../modeles";
import type { ModeleProduit } from "../requetes";
import {
  partiesRemplacees,
  resumeConfiguration,
  type ContenuConfiguration,
} from "../resume-modele";

/** En haut de la fiche : garder la configuration du produit comme modèle, ou importer un modèle (R5.17). */
export function BoutonsModele({
  restaurantId,
  produit,
  modeles,
  actifs,
}: {
  restaurantId: string;
  produit: { id: string; nom: string; contenu: ContenuConfiguration };
  modeles: ModeleProduit[];
  /** Les modèles sont réservés à la formule Premium. */
  actifs: boolean;
}) {
  const [fenetre, setFenetre] = useState<"enregistrer" | "importer" | null>(null);
  const [nom, setNom] = useState("");
  const [choisi, setChoisi] = useState<string | null>(null);
  const [retour, setRetour] = useState<EtatFormulaire>(null);
  const [enCours, demarrer] = useTransition();

  const nomPris = retour?.erreur?.code === "CONFLIT";
  const modele = modeles.find(({ id }) => id === choisi);
  const remplace = modele ? partiesRemplacees(produit.contenu, modele.contenu) : null;
  const contenu = resumeConfiguration(produit.contenu);

  function ouvrir(laquelle: "enregistrer" | "importer") {
    setNom(produit.nom.slice(0, 80));
    setChoisi(null);
    setRetour(null);
    setFenetre(laquelle);
  }

  function enregistrer() {
    demarrer(async () => {
      const etat = await enregistrerModele(restaurantId, produit.id, nom, nomPris);
      setRetour(etat);
      if (etat?.ok) setFenetre(null);
    });
  }

  function importer() {
    if (!choisi) return;
    // En cas de succès, l'action recharge la fiche : seul un refus revient ici.
    demarrer(async () => setRetour(await importerModele(restaurantId, produit.id, choisi)));
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-center">
        <Bouton variante="secondaire" disabled={!actifs} onClick={() => ouvrir("enregistrer")}>
          <BookmarkPlus className="size-5" aria-hidden />
          Enregistrer comme modèle
        </Bouton>
        <Bouton variante="secondaire" disabled={!actifs} onClick={() => ouvrir("importer")}>
          <Download className="size-5" aria-hidden />
          Importer un modèle
        </Bouton>
        {actifs ? null : (
          <Badge ton="premium">
            <Lock className="size-3" aria-hidden /> Premium
          </Badge>
        )}
      </div>
      {fenetre ? null : <RetourFormulaire etat={retour} />}

      {fenetre === "enregistrer" ? (
        <Modale
          ouverte
          titre="Enregistrer comme modèle"
          onFermer={() => setFenetre(null)}
          actions={
            <>
              <Bouton variante="secondaire" disabled={enCours} onClick={() => setFenetre(null)}>
                Annuler
              </Bouton>
              <Bouton type="submit" form="formulaire-modele" enCours={enCours}>
                {nomPris ? "Remplacer ce modèle" : "Enregistrer"}
              </Bouton>
            </>
          }
        >
          <form
            id="formulaire-modele"
            noValidate
            className="flex flex-col gap-3"
            onSubmit={(evenement) => {
              evenement.preventDefault();
              enregistrer();
            }}
          >
            {nomPris ? (
              <Alerte ton="alerte">
                {retour?.erreur?.message} Remplacez-le, ou changez le nom.
              </Alerte>
            ) : (
              <RetourFormulaire etat={retour} />
            )}
            <Champ
              libelle="Nom du modèle"
              value={nom}
              maxLength={80}
              autoComplete="off"
              erreur={erreurChamp(retour, "nom")}
              onChange={(evenement) => {
                setNom(evenement.target.value);
                setRetour(null);
              }}
            />
            <p className="text-sm text-texte-doux">
              Toute la configuration est gardée{contenu ? ` : ${contenu}` : ""}, avec la catégorie
              et le temps de préparation.
            </p>
          </form>
        </Modale>
      ) : null}

      {fenetre === "importer" ? (
        <Modale
          ouverte
          titre="Importer un modèle"
          onFermer={() => setFenetre(null)}
          actions={
            modeles.length > 0 ? (
              <>
                <Bouton variante="secondaire" disabled={enCours} onClick={() => setFenetre(null)}>
                  Annuler
                </Bouton>
                <Bouton enCours={enCours} disabled={!modele} onClick={importer}>
                  {remplace ? "Remplacer et importer" : "Importer"}
                </Bouton>
              </>
            ) : undefined
          }
        >
          {modeles.length === 0 ? (
            <p className="text-texte-doux">
              Aucun modèle pour le moment. Ouvrez un produit déjà configuré et appuyez sur
              «&nbsp;Enregistrer comme modèle&nbsp;».
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              <RetourFormulaire etat={retour} />
              <fieldset className="flex max-h-72 flex-col gap-2 overflow-y-auto p-1">
                <legend className="sr-only">Modèle à importer</legend>
                {modeles.map(({ id, nom: nomModele, etapes, contenu: contenuModele }) => (
                  <label
                    key={id}
                    className={cn(
                      "flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2",
                      "has-focus-visible:ring-4 has-focus-visible:ring-focus",
                      id === choisi ? "border-marque bg-marque/5" : "border-bordure",
                    )}
                  >
                    <input
                      type="radio"
                      name="modele"
                      className="size-5 shrink-0 accent-marque"
                      aria-label={nomModele}
                      checked={id === choisi}
                      onChange={() => setChoisi(id)}
                    />
                    <span className="min-w-0 flex-1 break-words font-medium">
                      {nomModele}
                      <span className="block text-sm font-normal text-texte-doux">
                        {etapes.length > 0 ? etapes.join(", ") : resumeConfiguration(contenuModele)}
                      </span>
                    </span>
                  </label>
                ))}
              </fieldset>
              {remplace ? (
                <Alerte ton="alerte">
                  Le modèle va remplacer ce que ce produit a déjà : {remplace}.
                </Alerte>
              ) : null}
              <p className="text-sm text-texte-doux">
                La catégorie et le temps de préparation viennent aussi du modèle. Le nom, le prix,
                la photo, la description, les allergènes et la TVA de ce produit ne changent pas.
              </p>
            </div>
          )}
        </Modale>
      ) : null}
    </div>
  );
}

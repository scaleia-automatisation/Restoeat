"use client";

import { useState, useTransition } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { erreurChamp, RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import { Bouton, Champ, Modale } from "@/components/ui";
import type { EtatFormulaire } from "@/lib/formulaire";
import { renommerModele, supprimerModele } from "../modeles";

/** Boutons « Renommer » et « Supprimer » d'un modèle, chacun avec sa fenêtre. */
export function ActionsModele({
  restaurantId,
  modele,
}: {
  restaurantId: string;
  modele: { id: string; nom: string };
}) {
  const [fenetre, setFenetre] = useState<"renommer" | "supprimer" | null>(null);
  const [nom, setNom] = useState(modele.nom);
  const [retour, setRetour] = useState<EtatFormulaire>(null);
  const [enCours, demarrer] = useTransition();
  const idFormulaire = `renommer-${modele.id}`;

  function ouvrir(laquelle: "renommer" | "supprimer") {
    setNom(modele.nom);
    setRetour(null);
    setFenetre(laquelle);
  }

  function lancer(action: () => Promise<EtatFormulaire>) {
    demarrer(async () => {
      const etat = await action();
      setRetour(etat);
      if (etat?.ok) setFenetre(null);
    });
  }

  const annuler = (
    <Bouton variante="secondaire" disabled={enCours} onClick={() => setFenetre(null)}>
      Annuler
    </Bouton>
  );

  return (
    <div className="flex shrink-0 gap-2">
      <Bouton
        variante="secondaire"
        aria-label={`Renommer ${modele.nom}`}
        onClick={() => ouvrir("renommer")}
      >
        <Pencil className="size-4" aria-hidden />
        Renommer
      </Bouton>
      <Bouton
        variante="secondaire"
        className="text-danger"
        aria-label={`Supprimer ${modele.nom}`}
        onClick={() => ouvrir("supprimer")}
      >
        <Trash2 className="size-4" aria-hidden />
        Supprimer
      </Bouton>

      {fenetre === "renommer" ? (
        <Modale
          ouverte
          titre="Renommer le modèle"
          onFermer={() => setFenetre(null)}
          actions={
            <>
              {annuler}
              <Bouton type="submit" form={idFormulaire} enCours={enCours}>
                Enregistrer
              </Bouton>
            </>
          }
        >
          <form
            id={idFormulaire}
            noValidate
            className="flex flex-col gap-3"
            onSubmit={(evenement) => {
              evenement.preventDefault();
              lancer(() => renommerModele(restaurantId, modele.id, nom));
            }}
          >
            <RetourFormulaire etat={retour} />
            <Champ
              libelle="Nom du modèle"
              value={nom}
              maxLength={80}
              autoComplete="off"
              erreur={erreurChamp(retour, "nom")}
              onChange={(evenement) => setNom(evenement.target.value)}
            />
          </form>
        </Modale>
      ) : null}

      {fenetre === "supprimer" ? (
        <Modale
          ouverte
          titre="Supprimer ce modèle ?"
          onFermer={() => setFenetre(null)}
          actions={
            <>
              {annuler}
              <Bouton
                variante="danger"
                enCours={enCours}
                onClick={() => lancer(() => supprimerModele(restaurantId, modele.id))}
              >
                Supprimer
              </Bouton>
            </>
          }
        >
          <RetourFormulaire etat={retour} />
          <p className="break-words">
            « {modele.nom} » ne pourra plus être importé. Les produits qui l&apos;ont déjà importé
            ne changent pas.
          </p>
        </Modale>
      ) : null}
    </div>
  );
}

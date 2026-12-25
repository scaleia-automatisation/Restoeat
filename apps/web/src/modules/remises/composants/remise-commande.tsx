"use client";

import { useState } from "react";
import { Percent } from "lucide-react";
import type { Devise } from "@restoeat/shared";
import { Alerte, Bouton, Modale } from "@/components/ui";
import { accorderRemise, employesRemise } from "../actions";
import type { ReglagesRemise } from "../requetes";
import { ChoixDeRemise, type RemiseChoisie } from "./choix-remise";

/** Fiche d'une commande : accorder ou retirer une remise en deux touches (R9.21). */
export function RemiseCommande({
  restaurantId,
  commandeId,
  reglages,
  devise,
  produits,
  accordee,
}: {
  restaurantId: string;
  commandeId: string;
  reglages: ReglagesRemise;
  devise: Devise;
  produits: number;
  /** La commande a déjà une remise. */
  accordee: boolean;
}) {
  const [ouverte, setOuverte] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function appliquer(remise: RemiseChoisie | null) {
    setEnCours(true);
    setErreur(null);
    try {
      const resultat = await accorderRemise(restaurantId, commandeId, remise?.choix ?? null);
      if (resultat.ok) setOuverte(false);
      else setErreur(resultat.message);
    } catch {
      setErreur("Remise non enregistrée. Vérifiez la connexion puis réessayez.");
    }
    setEnCours(false);
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Bouton
          variante="secondaire"
          taille="grande"
          onClick={() => {
            setErreur(null);
            setOuverte(true);
          }}
        >
          <Percent className="size-5" aria-hidden />
          {accordee ? "Changer la remise" : "Faire une remise"}
        </Bouton>
        {accordee ? (
          <Bouton
            variante="secondaire"
            taille="grande"
            enCours={enCours && !ouverte}
            onClick={() => void appliquer(null)}
          >
            Retirer la remise
          </Bouton>
        ) : null}
      </div>
      {erreur && !ouverte ? <Alerte ton="danger">{erreur}</Alerte> : null}
      {ouverte ? (
        <Modale ouverte titre="Faire une remise" onFermer={() => setOuverte(false)}>
          <ChoixDeRemise
            reglages={reglages}
            devise={devise}
            produits={produits}
            chargerEmployes={() => employesRemise(restaurantId)}
            enCours={enCours}
            erreur={erreur}
            onChoisir={(remise) => void appliquer(remise)}
          />
        </Modale>
      ) : null}
    </>
  );
}

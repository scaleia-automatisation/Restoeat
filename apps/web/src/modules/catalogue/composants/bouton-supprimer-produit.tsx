"use client";

import { useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { Trash2 } from "lucide-react";
import { Bouton, Modale } from "@/components/ui";

/** Icône « Supprimer » d'un produit : l'action ne part qu'après confirmation. */
export function BoutonSupprimerProduit({
  nom,
  supprimer,
}: {
  nom: string;
  supprimer: () => Promise<void>;
}) {
  const [ouverte, setOuverte] = useState(false);
  const [enCours, demarrer] = useTransition();
  const declencheur = useRef<HTMLButtonElement>(null);

  function fermer() {
    // La page reste inerte tant que la fenêtre est là : la retirer avant de rendre le focus.
    flushSync(() => setOuverte(false));
    declencheur.current?.focus();
  }

  return (
    <>
      <button
        ref={declencheur}
        type="button"
        onClick={() => setOuverte(true)}
        className="rounded-lg p-2.5 text-texte-doux hover:bg-danger/10 hover:text-danger focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
        aria-label={`Supprimer ${nom}`}
        title="Supprimer"
      >
        <Trash2 className="size-4" aria-hidden />
      </button>
      {/* Montée à l'ouverture seulement : une seule fenêtre dans la page, pas une par produit. */}
      {ouverte ? (
        <Modale
          ouverte
          titre="Supprimer ce produit ?"
          onFermer={fermer}
          actions={
            <>
              <Bouton variante="secondaire" onClick={fermer} disabled={enCours}>
                Annuler
              </Bouton>
              <Bouton
                variante="danger"
                enCours={enCours}
                onClick={() => demarrer(() => supprimer())}
              >
                Supprimer
              </Bouton>
            </>
          }
        >
          <p className="break-words">
            « {nom} » disparaîtra de votre carte. Les commandes déjà passées ne changent pas. Vous
            pourrez le restaurer depuis l&apos;onglet « Archivés ».
          </p>
        </Modale>
      ) : null}
    </>
  );
}

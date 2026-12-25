"use client";

import { useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { Archive } from "lucide-react";
import { RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import { Bouton, Modale } from "@/components/ui";
import type { EtatFormulaire } from "@/lib/formulaire";
import type { ActionCatalogue, ElementCatalogue } from "./bouton-supprimer";

/** Icône « Archiver » : le produit ou l'article quitte la carte après confirmation, et se restaure. */
export function BoutonArchiver({
  element,
  archiver,
  onFait,
}: {
  element: ElementCatalogue;
  archiver: ActionCatalogue;
  onFait?: (etat: EtatFormulaire) => void;
}) {
  const [ouverte, setOuverte] = useState(false);
  const [retour, setRetour] = useState<EtatFormulaire>(null);
  const [enCours, demarrer] = useTransition();
  const declencheur = useRef<HTMLButtonElement>(null);
  const { type, nom } = element;
  const libelle = type === "article" ? `Archiver l'article ${nom}` : `Archiver ${nom}`;

  function fermer() {
    // La page reste inerte tant que la fenêtre est là : la retirer avant de rendre le focus.
    flushSync(() => setOuverte(false));
    declencheur.current?.focus();
  }

  function valider() {
    demarrer(async () => {
      const etat = (await archiver()) ?? null;
      if (etat?.ok) onFait?.(etat);
      else setRetour(etat);
    });
  }

  return (
    <>
      <button
        ref={declencheur}
        type="button"
        onClick={() => {
          setRetour(null);
          setOuverte(true);
        }}
        className="flex size-9 items-center justify-center rounded-lg text-texte-doux hover:bg-bordure focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
        aria-label={libelle}
        title="Archiver"
      >
        <Archive className="size-4" aria-hidden />
      </button>
      {/* Montée à l'ouverture seulement : une seule fenêtre dans la page, pas une par ligne. */}
      {ouverte ? (
        <Modale
          ouverte
          titre={type === "article" ? "Archiver cet article ?" : "Archiver ce produit ?"}
          onFermer={fermer}
          actions={
            <>
              <Bouton
                variante="secondaire"
                taille="grande"
                className="flex-1 sm:flex-none"
                onClick={fermer}
                disabled={enCours}
              >
                Annuler
              </Bouton>
              <Bouton
                taille="grande"
                className="flex-1 sm:flex-none"
                enCours={enCours}
                onClick={valider}
              >
                Archiver
              </Bouton>
            </>
          }
        >
          <div className="flex flex-col gap-3 break-words">
            <RetourFormulaire etat={retour} />
            <p>
              {type === "article"
                ? `« ${nom} » ne sera plus proposé dans vos produits ni dans vos groupes.`
                : `« ${nom} » disparaîtra de votre carte.`}{" "}
              Vous pourrez le restaurer à tout moment depuis l&apos;onglet « Archivés ».
            </p>
          </div>
        </Modale>
      ) : null}
    </>
  );
}

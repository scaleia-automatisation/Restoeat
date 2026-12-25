"use client";

import { useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { Trash2 } from "lucide-react";
import { RetourFormulaire } from "@/components/formulaire/retour-formulaire";
import { Bouton, Modale } from "@/components/ui";
import type { EtatFormulaire } from "@/lib/formulaire";

export type ElementCatalogue = { type: "produit" | "article"; nom: string };

/** Action serveur qui renvoie son résultat, ou change de page. */
export type ActionCatalogue = () => Promise<EtatFormulaire | void>;

/**
 * Supprime un produit ou un article pour toujours, seulement après confirmation. Si la base refuse,
 * la fenêtre dit pourquoi et propose d'archiver à la place, quand `archiver` est fourni.
 */
export function BoutonSupprimer({
  element,
  supprimer,
  archiver,
  icone = false,
  onFait,
}: {
  element: ElementCatalogue;
  supprimer: ActionCatalogue;
  archiver?: ActionCatalogue;
  /** Icône seule, pour les listes du catalogue. */
  icone?: boolean;
  onFait?: (etat: EtatFormulaire) => void;
}) {
  const [ouverte, setOuverte] = useState(false);
  const [retour, setRetour] = useState<EtatFormulaire>(null);
  const [enCours, demarrer] = useTransition();
  const declencheur = useRef<HTMLButtonElement>(null);
  const refuse = retour?.ok === false;
  const { type, nom } = element;
  const libelle = type === "article" ? `Supprimer l'article ${nom}` : `Supprimer ${nom}`;

  function ouvrir() {
    setRetour(null);
    setOuverte(true);
  }

  function fermer() {
    // La page reste inerte tant que la fenêtre est là : la retirer avant de rendre le focus.
    flushSync(() => setOuverte(false));
    declencheur.current?.focus();
  }

  function lancer(action: ActionCatalogue) {
    demarrer(async () => {
      const etat = (await action()) ?? null;
      if (etat?.ok) onFait?.(etat);
      else setRetour(etat);
    });
  }

  return (
    <>
      {icone ? (
        <button
          ref={declencheur}
          type="button"
          onClick={ouvrir}
          className="flex size-9 items-center justify-center rounded-lg text-texte-doux hover:bg-danger/10 hover:text-danger focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus"
          aria-label={libelle}
          title="Supprimer"
        >
          <Trash2 className="size-4" aria-hidden />
        </button>
      ) : (
        <Bouton
          ref={declencheur}
          variante="secondaire"
          className="text-danger"
          onClick={ouvrir}
          aria-label={libelle}
        >
          <Trash2 className="size-4" aria-hidden />
          Supprimer
        </Bouton>
      )}
      {/* Montée à l'ouverture seulement : une seule fenêtre dans la page, pas une par ligne. */}
      {ouverte ? (
        <Modale
          ouverte
          titre={
            type === "article"
              ? "Supprimer définitivement cet article ?"
              : "Supprimer définitivement ce produit ?"
          }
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
                {refuse && !archiver ? "Fermer" : "Annuler"}
              </Bouton>
              {refuse ? (
                archiver ? (
                  <Bouton
                    taille="grande"
                    className="flex-1 px-3 sm:flex-none sm:px-6"
                    enCours={enCours}
                    onClick={() => lancer(archiver)}
                  >
                    Archiver à la place
                  </Bouton>
                ) : null
              ) : (
                <Bouton
                  variante="danger"
                  taille="grande"
                  className="flex-1 sm:flex-none"
                  enCours={enCours}
                  onClick={() => lancer(supprimer)}
                >
                  Supprimer
                </Bouton>
              )}
            </>
          }
        >
          {refuse ? (
            <RetourFormulaire etat={retour} />
          ) : (
            <div className="flex flex-col gap-3 break-words">
              <p>
                {type === "article"
                  ? `« ${nom} » sera effacé avec sa photo. Il quittera vos groupes et les étapes de vos produits.`
                  : `« ${nom} » sera effacé avec sa photo, ses étapes et ses réglages.`}{" "}
                <strong>C&apos;est définitif : vous ne pourrez pas le restaurer.</strong>
              </p>
              <p className="text-sm text-texte-doux">
                Les commandes déjà passées ne changent pas.
                {archiver ? " Pour pouvoir le remettre plus tard, archivez-le." : ""}
              </p>
            </div>
          )}
        </Modale>
      ) : null}
    </>
  );
}

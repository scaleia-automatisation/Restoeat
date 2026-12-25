"use client";

import { useState } from "react";
import { BrushCleaning, MonitorX } from "lucide-react";
import { Bouton, Modale } from "@/components/ui";

export interface ContenuEcran {
  aRemettre: number;
  enCuisine: number;
  remises: number;
  remisesPayees: number;
  nonPayees: number;
}

const commandes = (nombre: number) => `${nombre} commande${nombre > 1 ? "s" : ""}`;

/**
 * Deux boutons du comptoir. « Épurer » retire d'un geste les commandes remises et payées (R11.26).
 * « Vider » retire toutes les commandes, après une alerte (R11.25). Rien n'est effacé ni annulé.
 */
export function ViderEcran({
  contenu,
  onVider,
}: {
  contenu: ContenuEcran;
  onVider: (tout: boolean) => Promise<void>;
}) {
  const [demande, setDemande] = useState(false);
  const [enCours, setEnCours] = useState<"vider" | "epurer" | null>(null);
  const enAttente = contenu.aRemettre + contenu.enCuisine;
  const total = enAttente + contenu.remises;

  async function lancer(action: "vider" | "epurer") {
    setDemande(false);
    setEnCours(action);
    await onVider(action === "vider");
    setEnCours(null);
  }

  return (
    <div className="grid grid-cols-2 gap-2 px-4 pt-3 sm:flex sm:justify-end">
      <Bouton
        type="button"
        variante="secondaire"
        className="h-auto min-h-16 px-3 sm:px-6"
        disabled={contenu.remisesPayees === 0}
        enCours={enCours === "epurer"}
        onClick={() => void lancer("epurer")}
      >
        <BrushCleaning className="size-6 shrink-0" aria-hidden />
        <span className="text-left leading-tight">
          <span className="block text-base font-semibold">Épurer l&apos;écran</span>{" "}
          <span className="text-xs text-texte-doux">
            Remises et payées ({contenu.remisesPayees})
          </span>
        </span>
      </Bouton>
      <Bouton
        type="button"
        variante="secondaire"
        className="h-auto min-h-16 px-3 text-danger sm:px-6"
        disabled={total === 0}
        enCours={enCours === "vider"}
        onClick={() => setDemande(true)}
      >
        <MonitorX className="size-6 shrink-0" aria-hidden />
        <span className="text-left leading-tight">
          <span className="block text-base font-semibold">Vider l&apos;écran</span>{" "}
          <span className="text-xs">Tout retirer ({total})</span>
        </span>
      </Bouton>
      <Modale
        ouverte={demande}
        titre="Vider tout l'écran ?"
        onFermer={() => setDemande(false)}
        actions={
          <>
            <Bouton
              type="button"
              variante="secondaire"
              taille="grande"
              onClick={() => setDemande(false)}
            >
              Non, garder
            </Bouton>
            <Bouton
              type="button"
              variante="danger"
              taille="grande"
              onClick={() => void lancer("vider")}
            >
              Oui, vider
            </Bouton>
          </>
        }
      >
        <p className="text-lg">
          {commandes(total)} d&apos;aujourd&apos;hui et d&apos;hier {total > 1 ? "vont" : "va"}{" "}
          disparaître de cet écran.
        </p>
        {enAttente > 0 || contenu.nonPayees > 0 ? (
          <div className="mt-3 rounded-xl bg-danger-doux px-4 py-3 font-semibold text-danger">
            <p>Attention, dans cette liste :</p>
            <ul className="list-disc pl-5">
              {contenu.aRemettre > 0 ? (
                <li>{commandes(contenu.aRemettre)} à remettre au client</li>
              ) : null}
              {contenu.enCuisine > 0 ? <li>{commandes(contenu.enCuisine)} en cuisine</li> : null}
              {contenu.nonPayees > 0 ? (
                <li>
                  {commandes(contenu.nonPayees)} pas entièrement payée
                  {contenu.nonPayees > 1 ? "s" : ""}
                </li>
              ) : null}
            </ul>
          </div>
        ) : null}
        <p className="mt-3 text-texte-doux">
          Rien n&apos;est supprimé : tout reste dans «&nbsp;Commandes&nbsp;» et sur l&apos;écran
          cuisine. Les commandes programmées restent dans leur onglet.
        </p>
      </Modale>
    </div>
  );
}

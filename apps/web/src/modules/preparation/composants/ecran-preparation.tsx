"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { niveauAttente, type ParametresEcran } from "@restoeat/shared";
import { Bouton, Modale } from "@/components/ui";
import { cn } from "@/lib/cn";
import {
  grouperParCommande,
  LIBELLES_MODE_ECRAN,
  minutesEcoulees,
  minutesRestantes,
  type CommandeEcran,
  type FluxEcran,
  type TacheEcran,
} from "../flux";
import { EnTeteEcran } from "./en-tete-ecran";
import { useFluxEcran } from "./use-flux-ecran";
import { SonnerieEcran } from "./sonnerie-ecran";

const TONS_ATTENTE = {
  normal: "border-bordure",
  alerte: "border-alerte bg-alerte-doux",
  retard: "border-danger bg-danger-doux",
} as const;

interface Confirmation {
  tache: TacheEcran;
  quantite: number | null;
}

/**
 * Écran de préparation (R11.2 à R11.11) : temps réel, validation par produit ou par quantité,
 * confirmation facultative, code couleur selon l'attente, indicateur de connexion.
 */
export function EcranPreparation({ initial }: { initial: FluxEcran }) {
  const { flux, alerte, enLigne, maintenant, charger, supabase } = useFluxEcran(
    initial,
    (ancien, nouveau) => {
      const connues = new Set(ancien.taches.map((tache) => tache.commande_id));
      const commandes = grouperParCommande(
        nouveau.taches.filter((tache) => !connues.has(tache.commande_id)),
      );
      return commandes.length > 0 ? { nature: "nouvelle", commandes } : null;
    },
  );
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);
  const ecranId = initial.ecran.id;
  const parametres: ParametresEcran = flux.ecran.parametres;

  async function valider(tache: TacheEcran, quantite: number | null) {
    setConfirmation(null);
    setEnCours(tache.id);
    const { error } = await supabase.rpc("valider_tache", {
      tache: tache.id,
      quantite,
      ecran: ecranId,
    });
    setEnCours(null);
    setMessage(error ? (error.message ?? "Validation impossible.") : null);
    await charger();
  }

  function demanderValidation(tache: TacheEcran, quantite: number | null) {
    if (parametres.confirmation) setConfirmation({ tache, quantite });
    else void valider(tache, quantite);
  }

  const commandes = grouperParCommande(flux.taches);
  const parProduit = flux.ecran.affichage === "par_produit";

  return (
    <div
      className={cn(
        "flex min-h-dvh flex-col bg-fond text-texte",
        parametres.grandesCartes && "text-lg",
      )}
    >
      <EnTeteEcran
        nom={flux.ecran.nom}
        enLigne={enLigne}
        rushJusquAu={flux.rush_jusqu_au}
        sonnerie={<SonnerieEcran flux={flux} alerte={alerte} maintenant={maintenant} />}
      />

      {message ? (
        <p role="alert" className="bg-danger-doux px-4 py-2 text-sm text-danger">
          {message}
        </p>
      ) : null}

      <main className="flex-1 p-4">
        {flux.bloque ? (
          <p className="mx-auto mt-16 max-w-md text-center text-lg">{flux.bloque}</p>
        ) : flux.taches.length === 0 ? (
          <p className="mt-16 text-center text-lg text-texte-doux">Aucune commande en cours.</p>
        ) : (
          <ul
            aria-label="Commandes en préparation"
            className={cn(
              "grid gap-4",
              flux.ecran.orientation === "portrait"
                ? "grid-cols-1 sm:grid-cols-2"
                : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
            )}
          >
            {parProduit
              ? flux.taches.map((tache) => (
                  <CarteCommande
                    key={tache.id}
                    commande={{ ...grouperParCommande([tache])[0]!, id: tache.id }}
                    parametres={parametres}
                    maintenant={maintenant}
                    enCours={enCours}
                    onValider={demanderValidation}
                  />
                ))
              : commandes.map((commande) => (
                  <CarteCommande
                    key={commande.id}
                    commande={commande}
                    parametres={parametres}
                    maintenant={maintenant}
                    enCours={enCours}
                    onValider={demanderValidation}
                  />
                ))}
          </ul>
        )}
      </main>

      <Modale
        ouverte={confirmation !== null}
        titre="Confirmer que ce produit est prêt ?"
        onFermer={() => setConfirmation(null)}
        actions={
          <>
            <Bouton type="button" variante="secondaire" onClick={() => setConfirmation(null)}>
              Annuler
            </Bouton>
            <Bouton
              type="button"
              onClick={() =>
                confirmation && void valider(confirmation.tache, confirmation.quantite)
              }
            >
              Confirmer
            </Bouton>
          </>
        }
      >
        {confirmation ? (
          <p className="text-lg">
            Commande n° {confirmation.tache.numero} :{" "}
            <strong>
              {confirmation.quantite ??
                confirmation.tache.quantite - confirmation.tache.quantite_prete}{" "}
              × {confirmation.tache.produit}
            </strong>
          </p>
        ) : null}
      </Modale>
    </div>
  );
}

function CarteCommande({
  commande,
  parametres,
  maintenant,
  enCours,
  onValider,
}: {
  commande: CommandeEcran;
  parametres: ParametresEcran;
  maintenant: number;
  enCours: string | null;
  onValider: (tache: TacheEcran, quantite: number | null) => void;
}) {
  const minutes = minutesEcoulees(commande.recueLe, maintenant);
  const restantes = minutesRestantes(commande.taches[0]?.estimee_le ?? null, maintenant);
  const niveau = niveauAttente(minutes, parametres);
  return (
    <li
      aria-label={`Commande ${commande.numero}`}
      className={cn(
        "flex flex-col rounded-2xl border-2 bg-surface shadow-sm",
        TONS_ATTENTE[niveau],
      )}
    >
      <div className="flex items-start justify-between gap-2 border-b border-bordure px-4 py-3">
        <div>
          <p className="text-2xl font-bold">n° {commande.numero}</p>
          <p className="text-sm text-texte-doux">
            {LIBELLES_MODE_ECRAN[commande.mode]}
            {commande.emplacement ? ` · ${commande.emplacement}` : ""}
            {commande.prenomClient ? ` · ${commande.prenomClient}` : ""}
          </p>
          {restantes !== null ? (
            <p className="text-xs text-texte-doux">Prête dans ~{restantes} min</p>
          ) : null}
        </div>
        {parametres.chronometre ? (
          <span
            className={cn(
              "rounded-lg px-2 py-1 text-sm font-semibold tabular-nums",
              niveau === "retard" && "bg-danger text-white",
              niveau === "alerte" && "bg-alerte text-white",
            )}
          >
            {minutes} min
          </span>
        ) : null}
      </div>
      {commande.instructions ? (
        <p className="border-b border-bordure px-4 py-2 text-sm font-medium">
          ⚠ {commande.instructions}
        </p>
      ) : null}
      <ul className="flex flex-col divide-y divide-bordure">
        {commande.taches.map((tache) => (
          <LigneTache key={tache.id} tache={tache} enCours={enCours} onValider={onValider} />
        ))}
      </ul>
    </li>
  );
}

function LigneTache({
  tache,
  enCours,
  onValider,
}: {
  tache: TacheEcran;
  enCours: string | null;
  onValider: (tache: TacheEcran, quantite: number | null) => void;
}) {
  const reste = tache.quantite - tache.quantite_prete;
  const prete = tache.statut === "prete";
  const occupe = enCours === tache.id;
  return (
    <li className={cn("flex items-start justify-between gap-3 px-4 py-3", prete && "opacity-50")}>
      <div className="min-w-0">
        <p className={cn("font-semibold", prete && "line-through")}>
          {tache.quantite} × {tache.produit}
          {tache.variante ? ` (${tache.variante})` : ""}
        </p>
        {tache.options.length > 0 ? (
          <p className="text-sm text-texte-doux">
            {tache.options
              .map((option) => (option.quantite > 1 ? `${option.quantite} × ` : "") + option.nom)
              .join(", ")}
          </p>
        ) : null}
        {tache.instructions ? (
          <p className="text-sm font-medium text-alerte">{tache.instructions}</p>
        ) : null}
        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-texte-doux">
          {tache.poste ? (
            <span
              className="rounded-full px-2 py-0.5 font-medium text-white"
              style={{ backgroundColor: tache.poste.couleur }}
            >
              {tache.poste.nom}
            </span>
          ) : null}
          {tache.quantite > 1 ? (
            <span>
              {tache.quantite_prete} / {tache.quantite} prêt(s)
            </span>
          ) : null}
        </p>
      </div>
      {prete ? (
        <span className="flex items-center gap-1 text-sm font-medium text-succes">
          <Check className="size-4" aria-hidden /> Prêt
        </span>
      ) : (
        <div className="flex shrink-0 gap-2">
          {reste > 1 ? (
            <Bouton
              type="button"
              variante="secondaire"
              disabled={occupe}
              onClick={() => onValider(tache, 1)}
              aria-label={`Valider 1 ${tache.produit} (commande ${tache.numero})`}
            >
              +1
            </Bouton>
          ) : null}
          <Bouton
            type="button"
            disabled={occupe}
            onClick={() => onValider(tache, null)}
            aria-label={`${tache.produit} prêt (commande ${tache.numero})`}
          >
            <Check className="size-5" aria-hidden />
          </Bouton>
        </div>
      )}
    </li>
  );
}

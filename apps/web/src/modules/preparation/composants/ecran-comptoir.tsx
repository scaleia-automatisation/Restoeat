"use client";

import { useState } from "react";
import { Bouton } from "@/components/ui";
import {
  LIBELLES_MODE_ECRAN,
  libelleHeurePrevue,
  type CommandeAffichee,
  type FluxEcran,
} from "../flux";
import { ActionsCommande } from "./actions-commande";
import { CommandesProgrammees } from "./commandes-programmees";
import { DetailCommande } from "./detail-commande";
import { EncaisserComptoir } from "./encaisser-comptoir";
import { EnTeteEcran } from "./en-tete-ecran";
import { EtatCommande } from "./etat-commande";
import { CommandesRemises, OngletsJour, useJoursComptoir } from "./jours-comptoir";
import { PaiementComptoir } from "./paiement-comptoir";
import { TempsEcoule } from "./temps-ecoule";
import { ViderEcran } from "./vider-ecran";
import { useFluxEcran } from "./use-flux-ecran";
import { SonnerieEcran } from "./sonnerie-ecran";

const FOCUS = "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus";

/**
 * Écran comptoir : suivi des commandes et remise au client quand elles sont prêtes.
 * Toucher une commande ouvre son contenu (R11.12).
 */
export function EcranComptoir({ initial }: { initial: FluxEcran }) {
  const { flux, alerte, enLigne, maintenant, charger, supabase } = useFluxEcran(
    initial,
    (ancien, nouveau) => {
      const pretes = new Set(ancien.commandes.filter((c) => c.statut === "prete").map((c) => c.id));
      const commandes = nouveau.commandes.filter((c) => c.statut === "prete" && !pretes.has(c.id));
      return commandes.length > 0 ? { nature: "prete", commandes } : null;
    },
  );
  const [message, setMessage] = useState<string | null>(null);
  const [ouverteId, setOuverteId] = useState<string | null>(null);
  const [aEncaisser, setAEncaisser] = useState<{ id: string; numero: string } | null>(null);

  async function remettre(commandeId: string) {
    const { error } = await supabase.rpc("remettre_commande", {
      commande: commandeId,
      ecran: flux.ecran.id,
    });
    setMessage(error ? (error.message ?? "Remise impossible.") : null);
    await charger();
  }

  /** Retire de cet écran toutes les commandes, ou seulement celles remises et payées. */
  async function vider(tout: boolean) {
    const { error } = await supabase.rpc("vider_ecran_comptoir", {
      ecran: flux.ecran.id,
      tout,
      jusqu_a: flux.maintenant,
    });
    setMessage(error ? (error.message ?? "L'écran n'a pas pu être vidé.") : null);
    await charger();
  }

  const {
    jour,
    setJour,
    commandes,
    nombres,
    remises,
    programmees,
    fuseau,
    paiements,
    peutEncaisser,
    contenuEcran,
  } = useJoursComptoir(flux, supabase);
  const pretes = commandes.filter((c) => c.statut === "prete");
  const enCours = commandes.filter((c) => c.statut !== "prete");
  // Une commande annulée pendant la lecture referme la fenêtre.
  const ouverte =
    [
      ...flux.commandes,
      ...programmees.map((c) => ({ ...c, heure_prevue: c.heure })),
      ...remises,
    ].find((c) => c.id === ouverteId) ?? null;
  const actions = ({ id, numero }: { id: string; numero: string }) => (
    <ActionsCommande
      numero={numero}
      paiement={paiements[id]}
      peutEncaisser={peutEncaisser}
      onVoir={() => setOuverteId(id)}
      onEncaisser={() => setAEncaisser({ id, numero })}
    />
  );

  return (
    <div className="flex min-h-dvh flex-col bg-fond text-texte">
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
      {flux.bloque ? null : <OngletsJour jour={jour} nombres={nombres} onChoisir={setJour} />}
      {flux.bloque || jour === "programmees" ? null : (
        <ViderEcran contenu={contenuEcran} onVider={vider} />
      )}
      {flux.bloque ? (
        <p className="mx-auto mt-16 max-w-md text-center text-lg">{flux.bloque}</p>
      ) : jour === "programmees" ? (
        <CommandesProgrammees
          commandes={programmees}
          fuseau={fuseau}
          maintenant={maintenant}
          onRemettre={(commandeId) => void remettre(commandeId)}
          actions={actions}
        />
      ) : (
        <main className="grid flex-1 content-start gap-x-4 gap-y-6 p-4 lg:grid-cols-2">
          <section aria-labelledby="titre-a-remettre">
            <h2 id="titre-a-remettre" className="mb-3 text-lg font-semibold">
              À remettre ({pretes.length})
            </h2>
            {pretes.length === 0 ? (
              <p className="text-texte-doux">Aucune commande prête.</p>
            ) : (
              <ul className="flex flex-col gap-3" aria-label="Commandes à remettre">
                {pretes.map((commande) => (
                  <li
                    key={commande.id}
                    aria-label={`Commande ${commande.numero}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-succes bg-succes-doux p-4"
                  >
                    <button
                      type="button"
                      aria-haspopup="dialog"
                      onClick={() => setOuverteId(commande.id)}
                      className={`min-w-0 rounded-lg text-left ${FOCUS}`}
                    >
                      <span className="text-2xl font-bold">n° {commande.numero}</span>
                      <span className="block text-sm text-texte-doux">
                        {LIBELLES_MODE_ECRAN[commande.mode]}
                        {commande.emplacement ? ` · ${commande.emplacement}` : ""}
                        {commande.prenom ? ` · ${commande.prenom}` : ""}
                      </span>
                      <Remise commande={commande} flux={flux} maintenant={maintenant} />
                    </button>
                    <span className="flex items-center gap-2">
                      {commande.recue_le ? (
                        <TempsEcoule depuis={commande.recue_le} maintenant={maintenant} />
                      ) : null}
                      <EtatCommande etat="prete" />
                    </span>
                    {actions(commande)}
                    <Bouton
                      type="button"
                      className="ml-auto"
                      onClick={() => void remettre(commande.id)}
                    >
                      {commande.mode === "sur_place" ? "Servie" : "Remise au client"}
                    </Bouton>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section aria-labelledby="titre-en-cours">
            <h2 id="titre-en-cours" className="mb-3 text-lg font-semibold">
              En cuisine ({enCours.length})
            </h2>
            <ul className="flex flex-col gap-2" aria-label="Commandes en cuisine">
              {enCours.map((commande) => (
                <li
                  key={commande.id}
                  aria-label={`Commande ${commande.numero}`}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-bordure bg-surface px-4 py-3"
                >
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    onClick={() => setOuverteId(commande.id)}
                    className={`min-w-0 rounded-lg text-left ${FOCUS}`}
                  >
                    <span className="font-semibold">n° {commande.numero}</span>
                    <span className="ml-2 text-sm text-texte-doux">
                      {LIBELLES_MODE_ECRAN[commande.mode]}
                      {commande.emplacement ? ` · ${commande.emplacement}` : ""}
                      {commande.prenom ? ` · ${commande.prenom}` : ""}
                    </span>
                    <Remise commande={commande} flux={flux} maintenant={maintenant} />
                  </button>
                  <span className="ml-auto flex shrink-0 items-center gap-2 text-sm">
                    {commande.recue_le ? (
                      <TempsEcoule depuis={commande.recue_le} maintenant={maintenant} />
                    ) : null}
                    <EtatCommande etat={commande.statut} />
                  </span>
                  {actions(commande)}
                </li>
              ))}
            </ul>
          </section>
          <CommandesRemises commandes={remises} fuseau={fuseau} actions={actions} />
        </main>
      )}
      <DetailCommande
        commande={flux.bloque ? null : ouverte}
        flux={flux}
        maintenant={maintenant}
        supabase={supabase}
        onFermer={() => setOuverteId(null)}
      >
        {ouverte && paiements[ouverte.id] ? (
          <PaiementComptoir
            key={ouverte.id}
            commandeId={ouverte.id}
            restaurantId={flux.ecran.restaurant_id}
            statut={paiements[ouverte.id]!}
            fuseau={fuseau ?? "UTC"}
            supabase={supabase}
          />
        ) : null}
      </DetailCommande>
      {aEncaisser && !flux.bloque ? (
        <EncaisserComptoir
          key={aEncaisser.id}
          commande={aEncaisser}
          restaurantId={flux.ecran.restaurant_id}
          fuseau={fuseau ?? "UTC"}
          supabase={supabase}
          onFermer={() => setAEncaisser(null)}
          onEncaisse={(soldee) => {
            if (soldee) setAEncaisser(null);
            void charger();
          }}
        />
      ) : null}
    </div>
  );
}

/** Heure demandée et adresse de livraison, pour remettre la commande au bon moment. */
function Remise({
  commande,
  flux,
  maintenant,
}: {
  commande: CommandeAffichee;
  flux: FluxEcran;
  maintenant: number;
}) {
  const heure = libelleHeurePrevue(
    commande.mode,
    commande.heure_prevue,
    flux.restaurant.fuseau,
    maintenant,
  );
  return (
    <>
      {heure ? <span className="block font-bold">{heure}</span> : null}
      {commande.adresse_livraison ? (
        <span className="block break-words">{commande.adresse_livraison}</span>
      ) : null}
    </>
  );
}

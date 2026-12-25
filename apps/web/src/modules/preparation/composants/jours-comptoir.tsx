"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { avecNumeroAffiche, type NumeroDeCommande } from "@restoeat/shared";
import { cn } from "@/lib/cn";
import type { ModeCommande } from "@/modules/salle/requetes";
import { EtatCommande } from "./etat-commande";
import { LIBELLES_MODE_ECRAN, type CommandeAffichee, type FluxEcran } from "../flux";

export type StatutPaiementComptoir = "non_payee" | "partiellement_payee" | "payee" | "remboursee";

export type JourComptoir = "aujourdhui" | "hier" | "programmees";

const LIBELLES_ONGLET: Record<JourComptoir, string> = {
  aujourdhui: "Aujourd'hui",
  hier: "Hier",
  programmees: "Programmées",
};

interface CommandeRemise {
  id: string;
  numero: string;
  prenom: string | null;
  mode: ModeCommande;
  emplacement: string | null;
  remise_le: string | null;
  hier: boolean;
}

/** Commande à une heure demandée (retrait, livraison ou service), pas encore remise. */
export interface CommandeProgrammee {
  id: string;
  numero: string;
  prenom: string | null;
  mode: ModeCommande;
  emplacement: string | null;
  statut: "en_attente" | CommandeAffichee["statut"];
  heure: string;
}

/** Réponse de public.jours_comptoir. */
interface DetailJours {
  hier: string[];
  remises: CommandeRemise[];
  programmees?: CommandeProgrammee[];
  /** État du paiement de chaque commande affichée, sans montant. */
  paiements?: Record<string, StatutPaiementComptoir>;
  peut_encaisser?: boolean;
  fuseau?: string;
}

/**
 * Jour affiché au comptoir (R11.20). Le détail par jour est relu à chaque mise à jour du
 * flux. Tant qu'il n'est pas connu, tout reste dans « Aujourd'hui » : rien n'est caché.
 */
export function useJoursComptoir(flux: FluxEcran, supabase: SupabaseClient) {
  const [jour, setJour] = useState<JourComptoir>("aujourdhui");
  const [detail, setDetail] = useState<DetailJours>({ hier: [], remises: [] });

  useEffect(() => {
    let annule = false;
    void supabase.rpc("jours_comptoir", { ecran: flux.ecran.id }).then(({ data }) => {
      if (annule || !data) return;
      const jours = data as Omit<DetailJours, "remises" | "programmees"> & {
        remises: (Omit<CommandeRemise, "numero"> & NumeroDeCommande)[];
        programmees?: (Omit<CommandeProgrammee, "numero"> & NumeroDeCommande)[];
      };
      setDetail({
        ...jours,
        remises: jours.remises.map(avecNumeroAffiche<CommandeRemise>),
        programmees: jours.programmees?.map(avecNumeroAffiche<CommandeProgrammee>),
      });
    });
    return () => {
      annule = true;
    };
  }, [flux, supabase]);

  const dHier = new Set(detail.hier);
  const programmees = detail.programmees ?? [];
  const parJour = {
    aujourdhui: flux.commandes.filter((commande) => !dHier.has(commande.id)),
    hier: flux.commandes.filter((commande) => dHier.has(commande.id)),
  };
  return {
    jour,
    setJour,
    commandes: jour === "hier" ? parJour.hier : parJour.aujourdhui,
    programmees,
    nombres: {
      aujourdhui: parJour.aujourdhui.length,
      hier: parJour.hier.length,
      programmees: programmees.length,
    },
    fuseau: detail.fuseau,
    paiements: detail.paiements ?? {},
    peutEncaisser: detail.peut_encaisser ?? false,
    remises: detail.remises.filter((commande) => commande.hier === (jour === "hier")),
    /** Aujourd'hui et hier ensemble, pour « Vider » et « Épurer » (R11.25, R11.26). */
    contenuEcran: {
      aRemettre: flux.commandes.filter((commande) => commande.statut === "prete").length,
      enCuisine: flux.commandes.filter((commande) => commande.statut !== "prete").length,
      remises: detail.remises.length,
      remisesPayees: detail.remises.filter(({ id }) => detail.paiements?.[id] === "payee").length,
      nonPayees: [...flux.commandes, ...detail.remises].filter(({ id }) =>
        ["non_payee", "partiellement_payee"].includes(detail.paiements?.[id] ?? ""),
      ).length,
    },
  };
}

/** Trois gros onglets, avec le nombre de commandes pas encore remises. */
export function OngletsJour({
  jour,
  nombres,
  onChoisir,
}: {
  jour: JourComptoir;
  nombres: Record<JourComptoir, number>;
  onChoisir: (jour: JourComptoir) => void;
}) {
  return (
    <div role="group" aria-label="Commandes affichées" className="grid grid-cols-3 gap-2 px-4 pt-4">
      {(["aujourdhui", "hier", "programmees"] as const).map((valeur) => (
        <button
          key={valeur}
          type="button"
          aria-pressed={jour === valeur}
          onClick={() => onChoisir(valeur)}
          className={cn(
            "min-h-14 rounded-xl border px-1 text-sm font-semibold sm:px-3 sm:text-base",
            "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
            jour === valeur
              ? "border-marque bg-marque text-sur-marque"
              : "border-bordure bg-surface hover:bg-surface-relief",
          )}
        >
          {LIBELLES_ONGLET[valeur]} ({nombres[valeur]})
        </button>
      ))}
    </div>
  );
}

/** Commandes déjà remises du jour choisi, la plus récente d'abord. */
export function CommandesRemises({
  commandes,
  fuseau,
  actions,
}: {
  commandes: CommandeRemise[];
  fuseau?: string;
  actions: (commande: CommandeRemise) => ReactNode;
}) {
  return (
    <section aria-labelledby="titre-remises" className="lg:col-span-2">
      <h2 id="titre-remises" className="mb-3 text-lg font-semibold">
        Déjà remises ({commandes.length})
      </h2>
      {commandes.length === 0 ? (
        <p className="text-texte-doux">Aucune commande remise.</p>
      ) : (
        <ul className="grid gap-2 lg:grid-cols-2" aria-label="Commandes déjà remises">
          {commandes.map((commande) => (
            <li
              key={commande.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-bordure bg-surface px-4 py-3"
            >
              <span className="min-w-0">
                <span className="font-semibold">n° {commande.numero}</span>
                <span className="ml-2 text-sm text-texte-doux">
                  {LIBELLES_MODE_ECRAN[commande.mode]}
                  {commande.emplacement ? ` · ${commande.emplacement}` : ""}
                  {commande.prenom ? ` · ${commande.prenom}` : ""}
                </span>
              </span>
              <span className="ml-auto flex items-center gap-2 text-sm text-texte-doux">
                <EtatCommande etat="remise" />
                {commande.remise_le ? (
                  <span>
                    {new Date(commande.remise_le).toLocaleTimeString("fr-FR", {
                      hour: "2-digit",
                      minute: "2-digit",
                      timeZone: fuseau,
                    })}
                  </span>
                ) : null}
              </span>
              {actions(commande)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

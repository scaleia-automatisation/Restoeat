"use client";

import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { avecNumeroAffiche, type NumeroDeCommande } from "@restoeat/shared";
import { cn } from "@/lib/cn";
import type { ModeCommande } from "@/modules/salle/requetes";
import { LIBELLES_MODE_ECRAN, type CommandeAffichee, type FluxEcran } from "../flux";

export type JourComptoir = "aujourdhui" | "hier";

interface CommandeRemise {
  id: string;
  numero: string;
  prenom: string | null;
  mode: ModeCommande;
  emplacement: string | null;
  remise_le: string | null;
  hier: boolean;
}

/** Réponse de public.jours_comptoir. */
interface DetailJours {
  hier: string[];
  remises: CommandeRemise[];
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
      const jours = data as Omit<DetailJours, "remises"> & {
        remises: (Omit<CommandeRemise, "numero"> & NumeroDeCommande)[];
      };
      setDetail({ ...jours, remises: jours.remises.map(avecNumeroAffiche<CommandeRemise>) });
    });
    return () => {
      annule = true;
    };
  }, [flux, supabase]);

  const dHier = new Set(detail.hier);
  const parJour: Record<JourComptoir, CommandeAffichee[]> = {
    aujourdhui: flux.commandes.filter((commande) => !dHier.has(commande.id)),
    hier: flux.commandes.filter((commande) => dHier.has(commande.id)),
  };
  return {
    jour,
    setJour,
    commandes: parJour[jour],
    nombres: { aujourdhui: parJour.aujourdhui.length, hier: parJour.hier.length },
    fuseau: detail.fuseau,
    remises: detail.remises.filter((commande) => commande.hier === (jour === "hier")),
  };
}

/** Deux gros onglets, avec le nombre de commandes pas encore remises. */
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
    <div role="group" aria-label="Jour affiché" className="grid grid-cols-2 gap-2 px-4 pt-4">
      {(["aujourdhui", "hier"] as const).map((valeur) => (
        <button
          key={valeur}
          type="button"
          aria-pressed={jour === valeur}
          onClick={() => onChoisir(valeur)}
          className={cn(
            "h-14 rounded-xl border px-3 text-base font-semibold",
            "focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus",
            jour === valeur
              ? "border-marque bg-marque text-sur-marque"
              : "border-bordure bg-surface hover:bg-surface-relief",
          )}
        >
          {valeur === "hier" ? "Hier" : "Aujourd'hui"} ({nombres[valeur]})
        </button>
      ))}
    </div>
  );
}

/** Commandes déjà remises du jour choisi, la plus récente d'abord. */
export function CommandesRemises({
  commandes,
  fuseau,
}: {
  commandes: CommandeRemise[];
  fuseau?: string;
}) {
  return (
    <section aria-labelledby="titre-remises" className="lg:col-span-2">
      <h2 id="titre-remises" className="mb-3 text-lg font-semibold">
        Déjà remises ({commandes.length})
      </h2>
      {commandes.length === 0 ? (
        <p className="text-texte-doux">Aucune commande remise.</p>
      ) : (
        <ul
          className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3"
          aria-label="Commandes déjà remises"
        >
          {commandes.map((commande) => (
            <li
              key={commande.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-bordure bg-surface px-4 py-3"
            >
              <span className="min-w-0">
                <span className="font-semibold">n° {commande.numero}</span>
                <span className="ml-2 text-sm text-texte-doux">
                  {LIBELLES_MODE_ECRAN[commande.mode]}
                  {commande.emplacement ? ` · ${commande.emplacement}` : ""}
                  {commande.prenom ? ` · ${commande.prenom}` : ""}
                </span>
              </span>
              {commande.remise_le ? (
                <span className="shrink-0 text-sm text-texte-doux">
                  {new Date(commande.remise_le).toLocaleTimeString("fr-FR", {
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: fuseau,
                  })}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

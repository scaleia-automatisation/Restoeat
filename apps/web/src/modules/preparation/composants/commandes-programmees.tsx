"use client";

import type { ReactNode } from "react";
import { Badge, Bouton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { LIBELLES_MODE_ECRAN } from "../flux";
import type { CommandeProgrammee } from "./jours-comptoir";

const LIBELLES_STATUT: Record<CommandeProgrammee["statut"], string> = {
  en_attente: "En attente",
  nouvelle: "Nouvelle",
  en_preparation: "En préparation",
  prete: "Prête",
};

const jourDe = (instant: number, fuseau?: string) =>
  new Date(instant).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: fuseau,
  });

/** Onglet « Programmées » : la prochaine heure demandée d'abord (R11.21). */
export function CommandesProgrammees({
  commandes,
  fuseau,
  maintenant,
  onRemettre,
  actions,
}: {
  commandes: CommandeProgrammee[];
  fuseau?: string;
  maintenant: number;
  onRemettre: (commandeId: string) => void;
  actions: (commande: CommandeProgrammee) => ReactNode;
}) {
  const aujourdhui = jourDe(maintenant, fuseau);
  return (
    <main className="flex-1 p-4">
      <h2 className="mb-3 text-lg font-semibold">Commandes programmées ({commandes.length})</h2>
      {commandes.length === 0 ? (
        <p className="text-texte-doux">Aucune commande programmée.</p>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2" aria-label="Commandes programmées">
          {commandes.map((commande) => {
            const instant = Date.parse(commande.heure);
            const jour = jourDe(instant, fuseau);
            const enRetard = instant < maintenant;
            const prete = commande.statut === "prete";
            return (
              <li
                key={commande.id}
                aria-label={`Commande ${commande.numero}`}
                className={cn(
                  "flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 p-4",
                  prete ? "border-succes bg-succes-doux" : "border-bordure bg-surface",
                )}
              >
                <span className="min-w-0">
                  <span className="text-2xl font-bold">
                    {new Date(instant).toLocaleTimeString("fr-FR", {
                      hour: "2-digit",
                      minute: "2-digit",
                      timeZone: fuseau,
                    })}
                  </span>
                  {jour === aujourdhui ? null : (
                    <span className="ml-2 font-semibold first-letter:uppercase">{jour}</span>
                  )}
                  <span className="block font-semibold">n° {commande.numero}</span>
                  <span className="block text-sm text-texte-doux">
                    {LIBELLES_MODE_ECRAN[commande.mode]}
                    {commande.emplacement ? ` · ${commande.emplacement}` : ""}
                    {commande.prenom ? ` · ${commande.prenom}` : ""}
                  </span>
                </span>
                <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
                  {enRetard ? (
                    <span className="rounded-full bg-danger-doux px-3 py-1 text-sm font-semibold text-danger">
                      Heure passée
                    </span>
                  ) : null}
                  {prete ? null : <Badge>{LIBELLES_STATUT[commande.statut]}</Badge>}
                  {actions(commande)}
                  {prete ? (
                    <Bouton type="button" onClick={() => onRemettre(commande.id)}>
                      {commande.mode === "sur_place" ? "Servie" : "Remise au client"}
                    </Bouton>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}

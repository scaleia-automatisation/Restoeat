"use client";

import { useState } from "react";
import { Badge, Bouton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { LIBELLES_MODE_ECRAN, minutesRestantes, type FluxEcran } from "../flux";
import { EnTeteEcran } from "./en-tete-ecran";
import { useFluxEcran } from "./use-flux-ecran";
import { SonnerieEcran } from "./sonnerie-ecran";

const LIBELLES_STATUT = { nouvelle: "Nouvelle", en_preparation: "En préparation", prete: "Prête" };

/** Écran comptoir : suivi des commandes et remise au client quand elles sont prêtes. */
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

  async function remettre(commandeId: string) {
    const { error } = await supabase.rpc("remettre_commande", {
      commande: commandeId,
      ecran: flux.ecran.id,
    });
    setMessage(error ? (error.message ?? "Remise impossible.") : null);
    await charger();
  }

  const pretes = flux.commandes.filter((c) => c.statut === "prete");
  const enCours = flux.commandes.filter((c) => c.statut !== "prete");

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
      {flux.bloque ? (
        <p className="mx-auto mt-16 max-w-md text-center text-lg">{flux.bloque}</p>
      ) : (
        <main className="grid flex-1 gap-4 p-4 lg:grid-cols-2">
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
                    className="flex items-center justify-between gap-3 rounded-2xl border-2 border-succes bg-succes-doux p-4"
                  >
                    <span>
                      <span className="text-2xl font-bold">n° {commande.numero}</span>
                      <span className="block text-sm text-texte-doux">
                        {LIBELLES_MODE_ECRAN[commande.mode]}
                        {commande.emplacement ? ` · ${commande.emplacement}` : ""}
                        {commande.prenom ? ` · ${commande.prenom}` : ""}
                      </span>
                    </span>
                    <Bouton type="button" onClick={() => void remettre(commande.id)}>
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
              {enCours.map((commande) => {
                const restantes = minutesRestantes(commande.estimee_le, maintenant);
                return (
                  <li
                    key={commande.id}
                    className={cn(
                      "flex items-center justify-between gap-3 rounded-xl border border-bordure bg-surface px-4 py-3",
                    )}
                  >
                    <span>
                      <span className="font-semibold">n° {commande.numero}</span>
                      <span className="ml-2 text-sm text-texte-doux">
                        {LIBELLES_MODE_ECRAN[commande.mode]}
                        {commande.prenom ? ` · ${commande.prenom}` : ""}
                      </span>
                    </span>
                    <span className="flex items-center gap-2 text-sm">
                      {restantes !== null ? <span>~{restantes} min</span> : null}
                      <Badge>{LIBELLES_STATUT[commande.statut]}</Badge>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        </main>
      )}
    </div>
  );
}

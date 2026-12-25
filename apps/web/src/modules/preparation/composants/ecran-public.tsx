"use client";

import { useContext, useEffect, useRef, useState } from "react";
import { lireEnvPublic } from "@/lib/env";
import { cn } from "@/lib/cn";
import { colonnesPubliques, minutesRestantes, type FluxEcran } from "../flux";
import { BoutonApercuDuBandeau } from "./apercu-ecran";
import { BoutonsDeSortie } from "./navigation-ecran";
import { useFluxEcran } from "./use-flux-ecran";

/** Une commande prête est mise en évidence pendant ces quelques secondes (R12.3). */
const EVIDENCE_MS = 20_000;

/**
 * Écran public (R12) : deux colonnes, numéro et prénom seulement, son et mise en évidence
 * quand une commande devient prête, disparition automatique, couleurs et logo du restaurant.
 */
export function EcranPublic({ initial }: { initial: FluxEcran }) {
  const { flux, enLigne, maintenant } = useFluxEcran(
    initial,
    (ancien, nouveau) => {
      const pretes = new Set(ancien.commandes.filter((c) => c.statut === "prete").map((c) => c.id));
      const commandes = nouveau.commandes.filter((c) => c.statut === "prete" && !pretes.has(c.id));
      return commandes.length > 0 ? { nature: "prete", commandes } : null;
    },
    { bipSeul: true },
  );
  const [recentes, setRecentes] = useState<Set<string>>(new Set());
  const vues = useRef(
    new Set(initial.commandes.filter((c) => c.statut === "prete").map((c) => c.id)),
  );

  useEffect(() => {
    const nouvelles = flux.commandes
      .filter((c) => c.statut === "prete" && !vues.current.has(c.id))
      .map((c) => c.id);
    if (nouvelles.length === 0) return;
    for (const id of nouvelles) vues.current.add(id);
    setRecentes((avant) => new Set([...avant, ...nouvelles]));
    const minuterie = setTimeout(() => {
      setRecentes((avant) => new Set([...avant].filter((id) => !nouvelles.includes(id))));
    }, EVIDENCE_MS);
    return () => clearTimeout(minuterie);
  }, [flux.commandes]);

  const navigation = useContext(BoutonsDeSortie);
  const { enPreparation, pretes } = colonnesPubliques(flux.commandes);
  const fond = flux.ecran.parametres.couleur || flux.restaurant.couleur || "#111827";
  const logo = flux.restaurant.logo_chemin
    ? `${lireEnvPublic().NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/images/${flux.restaurant.logo_chemin}`
    : null;

  return (
    <div className="flex min-h-dvh flex-col text-white" style={{ backgroundColor: fond }}>
      <header className="flex flex-wrap items-center justify-between gap-4 px-8 py-5">
        <div className="flex items-center gap-4">
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element -- logo public du stockage Supabase
            <img src={logo} alt="" className="size-16 rounded-xl bg-white object-contain p-1" />
          ) : null}
          <h1 className="text-3xl font-bold">{flux.restaurant.nom || flux.ecran.nom}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          {navigation}
          <BoutonApercuDuBandeau />
          <span
            role="status"
            className={cn("size-3 rounded-full", enLigne ? "bg-green-400" : "bg-red-500")}
            aria-label={enLigne ? "En ligne" : "Hors ligne"}
            title={enLigne ? "En ligne" : "Hors ligne"}
          />
        </div>
      </header>
      {flux.bloque ? (
        <p className="m-auto max-w-lg text-center text-2xl">{flux.bloque}</p>
      ) : (
        <main className="grid flex-1 grid-cols-2 gap-6 px-8 pb-8">
          <section aria-labelledby="titre-en-preparation" className="rounded-3xl bg-black/25 p-6">
            <h2 id="titre-en-preparation" className="mb-6 text-3xl font-semibold">
              En préparation
            </h2>
            <ul className="flex flex-col gap-3" aria-label="Commandes en préparation">
              {enPreparation.map((commande) => {
                const restantes = minutesRestantes(commande.estimee_le, maintenant);
                return (
                  <li
                    key={commande.id}
                    className="flex items-baseline justify-between gap-4 text-3xl"
                  >
                    <span>
                      <span className="font-bold tabular-nums">{commande.numero}</span>
                      {commande.prenom ? (
                        <span className="ml-3 opacity-90">{commande.prenom}</span>
                      ) : null}
                    </span>
                    {restantes !== null ? (
                      <span className="text-xl opacity-80">~{restantes} min</span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
          <section aria-labelledby="titre-pretes" className="rounded-3xl bg-white/15 p-6">
            <h2 id="titre-pretes" className="mb-6 text-3xl font-semibold">
              Prêtes
            </h2>
            <ul className="flex flex-col gap-3" aria-label="Commandes prêtes">
              {pretes.map((commande) => (
                <li
                  key={commande.id}
                  className={cn(
                    "flex items-baseline justify-between gap-4 rounded-2xl px-4 py-2 text-4xl transition",
                    recentes.has(commande.id) && "animate-pulse bg-white text-black",
                  )}
                >
                  <span>
                    <span className="font-bold tabular-nums">{commande.numero}</span>
                    {commande.prenom ? <span className="ml-3">{commande.prenom}</span> : null}
                  </span>
                  <span className="text-xl font-medium">À récupérer</span>
                </li>
              ))}
            </ul>
          </section>
        </main>
      )}
    </div>
  );
}

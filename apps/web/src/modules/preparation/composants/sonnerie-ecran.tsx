"use client";

import { BellRing } from "lucide-react";
import { cn } from "@/lib/cn";
import { ReglageSon } from "@/modules/commandes/composants/reglage-son";
import { texteSonnerie, type Sonnerie } from "@/modules/commandes/son-alerte";
import type { FluxEcran } from "../flux";

/** Une alerte ressort pendant une minute, puis reste lisible jusqu'à la suivante. */
const EVIDENCE_MS = 60_000;

export interface AlerteEcran extends Sonnerie {
  le: number;
}

/** Dans le bandeau d'un écran : quelle commande a sonné, à quelle heure, et le réglage du son. */
export function SonnerieEcran({
  flux,
  alerte,
  maintenant,
}: {
  flux: FluxEcran;
  alerte: AlerteEcran | null;
  maintenant: number;
}) {
  return (
    <>
      <p
        role="status"
        aria-label="Dernière alerte"
        className={cn(
          alerte && "flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold",
          alerte && (maintenant - alerte.le < EVIDENCE_MS ? "bg-black text-white" : "text-texte"),
        )}
      >
        {alerte ? (
          <>
            <BellRing className="size-5 shrink-0" aria-hidden />
            <span>
              {texteSonnerie(alerte)}
              <span className="ml-2 font-normal opacity-80">
                {new Date(alerte.le).toLocaleTimeString("fr-FR", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </span>
          </>
        ) : null}
      </p>
      {flux.ecran.parametres.son ? (
        <ReglageSon restaurantId={flux.ecran.restaurant_id} libelleVisible={false} />
      ) : null}
    </>
  );
}

import { Clock } from "lucide-react";
import { cn } from "@/lib/cn";
import { dureeComptoir } from "../duree";

/** Temps depuis l'arrivée de la commande, bordé de rouge en cas de retard (R11.24). */
export function TempsEcoule({ depuis, maintenant }: { depuis: string; maintenant: number }) {
  const { libelle, enRetard } = dureeComptoir(depuis, maintenant);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-lg border-2 px-2 py-1 text-sm font-semibold",
        enRetard ? "border-red-600 text-red-600" : "border-transparent",
      )}
    >
      <Clock className="size-4" aria-hidden />
      <span>
        <span className="sr-only">{enRetard ? "En retard, reçue il y a " : "Reçue il y a "}</span>
        {libelle}
      </span>
    </span>
  );
}

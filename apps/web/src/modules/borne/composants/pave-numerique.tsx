"use client";

import { Delete } from "lucide-react";
import { useTextes } from "@/lib/langues/contexte";

const TOUCHES = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
const CLASSE =
  "flex size-16 items-center justify-center rounded-full text-3xl font-bold tabular-nums transition active:scale-95 active:bg-bordure focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus";

/** Pavé à grosses touches rondes : une borne n'a pas toujours de clavier. */
export function PaveNumerique({
  onChiffre,
  onEffacer,
}: {
  onChiffre: (chiffre: string) => void;
  onEffacer: () => void;
}) {
  const t = useTextes();
  const touche = (chiffre: string) => (
    <button
      key={chiffre}
      type="button"
      onClick={() => onChiffre(chiffre)}
      className={`${CLASSE} border border-bordure bg-surface`}
    >
      {chiffre}
    </button>
  );
  return (
    <div
      role="group"
      aria-label={t.paveNumerique}
      className="mx-auto grid w-fit grid-cols-3 gap-x-7 gap-y-2.5"
    >
      {TOUCHES.map(touche)}
      <span aria-hidden />
      {touche("0")}
      <button type="button" aria-label={t.effacer} onClick={onEffacer} className={CLASSE}>
        <Delete className="size-8" aria-hidden />
      </button>
    </div>
  );
}

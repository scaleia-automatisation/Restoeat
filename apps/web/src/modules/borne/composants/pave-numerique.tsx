"use client";

import { Delete } from "lucide-react";

const TOUCHES = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
const CLASSE =
  "flex h-[clamp(4rem,7dvh,8rem)] items-center justify-center rounded-2xl bg-surface-relief text-2xl font-semibold tabular-nums transition active:scale-95 active:bg-bordure focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-focus @min-[40rem]:text-4xl";

/** Pavé à grosses touches : une borne n'a pas toujours de clavier. */
export function PaveNumerique({
  onChiffre,
  onEffacer,
}: {
  onChiffre: (chiffre: string) => void;
  onEffacer: () => void;
}) {
  const touche = (chiffre: string) => (
    <button key={chiffre} type="button" onClick={() => onChiffre(chiffre)} className={CLASSE}>
      {chiffre}
    </button>
  );
  return (
    <div role="group" aria-label="Pavé numérique" className="grid grid-cols-3 gap-3">
      {TOUCHES.map(touche)}
      <span aria-hidden />
      {touche("0")}
      <button type="button" aria-label="Effacer" onClick={onEffacer} className={CLASSE}>
        <Delete className="size-7" aria-hidden />
      </button>
    </div>
  );
}

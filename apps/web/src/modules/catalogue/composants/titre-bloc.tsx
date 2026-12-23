import type { ReactNode } from "react";

/** Titre des blocs Articles, Groupes et Variantes : bandeau noir en haut de la carte, texte blanc. */
export function TitreBloc({ children }: { children: ReactNode }) {
  return (
    <h2 className="-mx-5 -mt-5 mb-4 flex items-center gap-2 rounded-t-[0.9375rem] bg-black px-5 py-3 text-base font-semibold text-white">
      {children}
    </h2>
  );
}

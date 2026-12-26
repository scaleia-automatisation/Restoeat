"use client";

import { createContext, useContext, type ReactNode } from "react";
import { LANGUE_PAR_DEFAUT, type CodeLangue } from "./langues";
import { traduireMessage } from "./messages";
import { TEXTES, type Textes } from "./textes";

const ContexteLangue = createContext<CodeLangue>(LANGUE_PAR_DEFAUT);

/** Langue du client de la borne. En dehors (caisse, menu en ligne), tout reste en français. */
export function FournisseurLangue({
  langue,
  children,
}: {
  langue: CodeLangue;
  children: ReactNode;
}) {
  return <ContexteLangue value={langue}>{children}</ContexteLangue>;
}

export function useTextes(): Textes {
  return TEXTES[useContext(ContexteLangue)];
}

/** Pour les messages qui arrivent en français de la base ou des contrôles partagés. */
export function useTraduireMessage(): (message: string) => string {
  const langue = useContext(ContexteLangue);
  return (message) => traduireMessage(message, langue);
}

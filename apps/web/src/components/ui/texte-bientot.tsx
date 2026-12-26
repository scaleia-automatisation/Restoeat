"use client";

import { useTextes } from "@/lib/langues/contexte";

/** « Bientôt de retour », dans la langue du client de la borne. */
export function TexteBientot() {
  return useTextes().bientot;
}

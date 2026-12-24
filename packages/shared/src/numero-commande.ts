/** Numéro d'une commande tel que la base le rend dans ses réponses JSON. */
export interface NumeroDeCommande {
  /** Rang dans la journée, tous modes confondus. */
  numero: number;
  /** Lettre du mode puis rang : « L12 ». Absent des tickets émis avant cette numérotation. */
  numero_affiche?: string | null;
}

/** Le numéro à montrer : L pour livraison, E pour à emporter, S pour sur place (R8.1). */
export function numeroCommande({ numero, numero_affiche }: NumeroDeCommande): string {
  return numero_affiche ?? String(numero);
}

/** Remplace le rang interne par le numéro à montrer. */
export function avecNumeroAffiche<T extends { numero: string }>(
  brut: Omit<T, "numero"> & NumeroDeCommande,
): T {
  return { ...brut, numero: numeroCommande(brut) } as unknown as T;
}

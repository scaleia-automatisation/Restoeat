/** Son joué à l'arrivée d'une commande en ligne ou par QR code, choisi sur chaque appareil. */
export type SonAlerte = "bip" | "voix" | "aucun";

export const LIBELLES_SONS: Record<SonAlerte, string> = {
  bip: "Un bip",
  voix: "Une voix : « Nouvelle commande »",
  aucun: "Aucun son",
};

export function lireSonAlerte(valeur: string | null): SonAlerte {
  return valeur === "voix" || valeur === "aucun" ? valeur : "bip";
}

/** Phrase lue à voix haute : « Nouvelle commande numéro 12, par QR code. » */
export function phraseAlerte(commandes: { numero: number; origine: "marketplace" | "qr_code" }[]) {
  if (commandes.length === 0) return "";
  if (commandes.length > 1) return `${commandes.length} nouvelles commandes.`;
  const [commande] = commandes;
  return `Nouvelle commande numéro ${commande!.numero}, ${
    commande!.origine === "qr_code" ? "par QR code" : "en ligne"
  }.`;
}

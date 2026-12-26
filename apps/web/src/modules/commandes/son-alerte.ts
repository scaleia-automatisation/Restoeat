import type { ModeCommande } from "@/modules/salle/requetes";

/** Son joué à l'arrivée d'une commande, choisi sur chaque appareil. */
export type SonAlerte = "bip" | "voix" | "aucun";

export const LIBELLES_SONS: Record<SonAlerte, string> = {
  bip: "Un bip",
  voix: "Une voix : « Nouvelle commande »",
  aucun: "Aucun son",
};

export function lireSonAlerte(valeur: string | null): SonAlerte {
  return valeur === "voix" || valeur === "aucun" ? valeur : "bip";
}

export interface CommandeSonnee {
  id: string;
  /** Lettre du mode puis rang : « L12 ». */
  numero: string;
  mode: ModeCommande;
  emplacement?: string | null;
  origine?: "caisse" | "marketplace" | "qr_code" | "borne";
}

/** Ce qui fait sonner un écran : des commandes qui arrivent, ou qui deviennent prêtes. */
export interface Sonnerie {
  nature: "nouvelle" | "prete";
  commandes: CommandeSonnee[];
}

/** Une commande à retirer est « À emporter », qu'elle soit passée en ligne ou non. */
const MODES: Record<ModeCommande, string> = {
  sur_place: "Sur place",
  emporter: "À emporter",
  click_collect: "À emporter",
  livraison: "Livraison",
};

/** Le mode tel qu'il se dit à voix haute. */
const MODES_DITS: Record<ModeCommande, string> = {
  sur_place: "sur place",
  emporter: "à emporter",
  click_collect: "à emporter",
  livraison: "en livraison",
};

/**
 * Une voix de synthèse peut lire « L12 » comme une unité (« douze litres ») ou d'un seul bloc :
 * la lettre est écrite comme elle se prononce, puis séparée du nombre. « L12 » : « elle 12 ».
 */
const LETTRES_DITES: Record<string, string> = { L: "elle", E: "E", S: "esse" };

export function numeroDit(numero: string): string {
  return numero.replace(/^([LES])(?=\d)/, (lettre) => `${LETTRES_DITES[lettre]} `);
}

const ORIGINES = {
  caisse: null,
  marketplace: "en ligne",
  qr_code: "QR code",
  borne: "borne",
} as const;

/** « n° S12 · Sur place · Table 4 · QR code » */
export function detailCommandeSonnee(commande: CommandeSonnee): string {
  return [
    `n° ${commande.numero}`,
    MODES[commande.mode],
    commande.emplacement,
    commande.origine ? ORIGINES[commande.origine] : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Texte affiché : quelle commande vient de sonner. */
export function texteSonnerie({ nature, commandes }: Sonnerie): string {
  if (commandes.length === 1) {
    const detail = detailCommandeSonnee(commandes[0]!);
    return nature === "prete" ? `Commande prête : ${detail}` : `Nouvelle commande : ${detail}`;
  }
  const numeros = commandes.map((commande) => `n° ${commande.numero}`).join(", ");
  return nature === "prete"
    ? `${commandes.length} commandes prêtes : ${numeros}`
    : `${commandes.length} nouvelles commandes : ${numeros}`;
}

/**
 * Phrase lue à voix haute : « Nouvelle commande numéro S12, sur place, Table 4. »
 * ou « Commande numéro E12 à emporter prête. »
 */
export function phraseSonnerie({ nature, commandes }: Sonnerie): string {
  if (commandes.length !== 1) {
    return nature === "prete"
      ? `${commandes.length} commandes prêtes.`
      : `${commandes.length} nouvelles commandes.`;
  }
  const { mode, emplacement } = commandes[0]!;
  const numero = numeroDit(commandes[0]!.numero);
  if (nature === "prete") return `Commande numéro ${numero} ${MODES_DITS[mode]} prête.`;
  return `${[`Nouvelle commande numéro ${numero}`, MODES_DITS[mode], emplacement]
    .filter(Boolean)
    .join(", ")}.`;
}

/** Voix française de l'appareil : installée de préférence, car elle marche aussi sans Internet. */
export function choisirVoix<V extends { lang: string; localService: boolean }>(
  voix: V[],
): V | undefined {
  const francaises = voix.filter((v) => /^fr\b|^fr_/i.test(v.lang));
  return francaises.find((v) => v.localService) ?? francaises[0];
}

/** Durée pendant laquelle un autre onglet du même appareil n'annonce pas la même commande. */
export const SANS_REPETITION_MS = 30_000;

/**
 * Retire les commandes déjà annoncées par un autre onglet et rend le registre à garder.
 * `registre` associe « nature:commande » à l'instant de l'annonce.
 */
export function reserverAnnonce(
  registre: Record<string, number>,
  { nature, commandes }: Sonnerie,
  maintenant: number,
): { registre: Record<string, number>; restantes: CommandeSonnee[] } {
  const recent = Object.fromEntries(
    Object.entries(registre).filter(([, le]) => maintenant - le < SANS_REPETITION_MS),
  );
  const restantes = commandes.filter((commande) => !(`${nature}:${commande.id}` in recent));
  for (const commande of restantes) recent[`${nature}:${commande.id}`] = maintenant;
  return { registre: recent, restantes };
}

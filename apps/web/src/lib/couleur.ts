/** Teinte en degrés (0 à 360), saturation et luminosité entre 0 et 1. */
export type Tsl = { t: number; s: number; l: number };

const borner = (valeur: number) => Math.min(1, Math.max(0, valeur));

/** Code complet « #rrggbb » à partir d'une saisie souple (« F00 », « dc2626 », « #DC2626 »), sinon null. */
export function normaliserCouleur(saisie: string): string | null {
  const code = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(saisie.trim())?.[1]?.toLowerCase();
  if (!code) return null;
  return `#${code.length === 3 ? code.replace(/./g, "$&$&") : code}`;
}

/** Convertit un code « #rrggbb » en teinte, saturation et luminosité (modèle TSV). */
export function hexVersTsl(hex: string): Tsl {
  const [r, v, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
  const max = Math.max(r, v, b);
  const ecart = max - Math.min(r, v, b);
  let t = 0;
  if (ecart > 0) {
    if (max === r) t = ((v - b) / ecart + 6) % 6;
    else if (max === v) t = (b - r) / ecart + 2;
    else t = (r - v) / ecart + 4;
  }
  return { t: t * 60, s: max === 0 ? 0 : ecart / max, l: max };
}

export function tslVersHex({ t, s, l }: Tsl): string {
  const composante = (n: number) => {
    const k = (n + t / 60) % 6;
    const valeur = l - l * s * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(valeur * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${composante(5)}${composante(3)}${composante(1)}`;
}

/**
 * Couleur sous un point du cercle. `x` et `y` vont de -1 à 1 depuis le centre (y vers le bas) ;
 * la teinte part du haut dans le sens horaire, la saturation croît vers le bord.
 */
export function pointVersTeinte(x: number, y: number): Pick<Tsl, "t" | "s"> {
  return {
    t: ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360,
    s: borner(Math.hypot(x, y)),
  };
}

/** Position du repère sur le cercle, entre -1 et 1 depuis le centre. */
export function teinteVersPoint({ t, s }: Pick<Tsl, "t" | "s">): { x: number; y: number } {
  const angle = (t * Math.PI) / 180;
  return { x: Math.sin(angle) * s, y: -Math.cos(angle) * s };
}

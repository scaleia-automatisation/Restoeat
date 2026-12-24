/** Position géographique, en degrés décimaux. */
export interface Position {
  latitude: number;
  longitude: number;
}

/** Distance à vol d'oiseau en kilomètres (même formule que la marketplace, en base). */
export function distanceKm(a: Position, b: Position): number {
  const radians = (degres: number) => (degres * Math.PI) / 180;
  const h =
    Math.sin(radians(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(radians(a.latitude)) *
      Math.cos(radians(b.latitude)) *
      Math.sin(radians(b.longitude - a.longitude) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Au-delà, la position exacte d'un restaurant ne correspond manifestement pas à sa ville. */
export const ECART_MAX_VILLE_KM = 100;

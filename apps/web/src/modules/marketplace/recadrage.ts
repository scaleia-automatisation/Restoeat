/**
 * Calculs du recadrage d'une image dans un cadre de proportions imposées (sans navigateur,
 * donc testables). Le cadre est décrit par son zoom et par le point de l'image placé au centre.
 */
export interface Dimensions {
  largeur: number;
  hauteur: number;
}

export interface Cadre {
  /** 1 : l'image remplit juste le cadre ; au-delà, on se rapproche. */
  zoom: number;
  /** Point de l'image au centre du cadre, en fraction de sa largeur et de sa hauteur (0 à 1). */
  x: number;
  y: number;
}

export interface Format {
  /** Largeur divisée par hauteur. */
  proportions: number;
  largeurMax: number;
  /** Autorise à dézoomer jusqu'à voir l'image entière, avec des marges (logos non carrés). */
  marges: boolean;
}

export const FORMAT_LOGO: Format = { proportions: 1, largeurMax: 800, marges: true };
export const FORMAT_COUVERTURE: Format = { proportions: 2, largeurMax: 1600, marges: false };

export const ZOOM_MAX = 4;

const borner = (valeur: number, min: number, max: number) => Math.min(max, Math.max(min, valeur));

/** Largeur d'image visible au zoom 1 (l'image remplit le cadre, sans marge). */
function largeurRemplie(image: Dimensions, format: Format) {
  return Math.min(image.largeur, image.hauteur * format.proportions);
}

export function zoomMin(image: Dimensions, format: Format): number {
  if (!format.marges) return 1;
  return (
    largeurRemplie(image, format) / Math.max(image.largeur, image.hauteur * format.proportions)
  );
}

/** Partie de l'image visible dans le cadre, en pixels ; elle déborde de l'image s'il y a des marges. */
export function zoneVisible(image: Dimensions, format: Format, cadre: Cadre) {
  const largeur = largeurRemplie(image, format) / cadre.zoom;
  const hauteur = largeur / format.proportions;
  return {
    x: cadre.x * image.largeur - largeur / 2,
    y: cadre.y * image.hauteur - hauteur / 2,
    largeur,
    hauteur,
  };
}

/** Ramène le cadre dans l'image : zoom permis, pas de vide au bord, image centrée s'il y a des marges. */
export function limiterCadre(image: Dimensions, format: Format, cadre: Cadre): Cadre {
  const zoom = borner(cadre.zoom, zoomMin(image, format), ZOOM_MAX);
  const zone = zoneVisible(image, format, { ...cadre, zoom });
  const centrer = (position: number, visible: number, total: number) => {
    const demi = visible / total / 2;
    return demi >= 0.5 ? 0.5 : borner(position, demi, 1 - demi);
  };
  return {
    zoom,
    x: centrer(cadre.x, zone.largeur, image.largeur),
    y: centrer(cadre.y, zone.hauteur, image.hauteur),
  };
}

/** Cadre de départ : image centrée, entière quand les marges sont permises. */
export function cadreInitial(image: Dimensions, format: Format): Cadre {
  return { zoom: zoomMin(image, format), x: 0.5, y: 0.5 };
}

/** Fait glisser l'image ; `dx` et `dy` sont en fraction du cadre. */
export function deplacer(
  image: Dimensions,
  format: Format,
  cadre: Cadre,
  dx: number,
  dy: number,
): Cadre {
  const zone = zoneVisible(image, format, cadre);
  return limiterCadre(image, format, {
    zoom: cadre.zoom,
    x: cadre.x - (dx * zone.largeur) / image.largeur,
    y: cadre.y - (dy * zone.hauteur) / image.hauteur,
  });
}

/** Change le zoom en gardant sous le doigt le point `ancre` (fraction du cadre, centre par défaut). */
export function zoomer(
  image: Dimensions,
  format: Format,
  cadre: Cadre,
  zoom: number,
  ancre = { x: 0.5, y: 0.5 },
): Cadre {
  const nouveau = borner(zoom, zoomMin(image, format), ZOOM_MAX);
  const avant = zoneVisible(image, format, cadre);
  const apres = zoneVisible(image, format, { ...cadre, zoom: nouveau });
  return limiterCadre(image, format, {
    zoom: nouveau,
    x: cadre.x + ((ancre.x - 0.5) * (avant.largeur - apres.largeur)) / image.largeur,
    y: cadre.y + ((ancre.y - 0.5) * (avant.hauteur - apres.hauteur)) / image.hauteur,
  });
}

/** Taille du fichier produit : celle de la zone choisie, réduite au maximum utile, jamais agrandie. */
export function tailleExport(image: Dimensions, format: Format, cadre: Cadre): Dimensions {
  const zone = zoneVisible(image, format, cadre);
  const largeur = Math.max(1, Math.round(Math.min(format.largeurMax, zone.largeur)));
  return { largeur, hauteur: Math.max(1, Math.round(largeur / format.proportions)) };
}

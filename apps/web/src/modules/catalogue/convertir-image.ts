import sharp, { type Sharp } from "sharp";

/** Au-delà, l'image occuperait trop de mémoire une fois décompressée. */
const PIXELS_MAX = 50_000_000;

/**
 * Convertit une image en WebP, redressée selon l'orientation de l'appareil photo et réduite à
 * `coteMax` pixels. Le contenu réel du fichier décide du format, pas son nom. Les données cachées
 * de la photo (position GPS…) ne sont pas gardées. Échoue si le fichier n'est pas une image.
 */
export async function convertirEnWebp(donnees: Buffer, coteMax: number): Promise<Buffer> {
  const enWebp = (image: Sharp) =>
    image
      .resize({ width: coteMax, height: coteMax, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  try {
    return await enWebp(sharp(donnees, { limitInputPixels: PIXELS_MAX }).autoOrient());
  } catch (erreur) {
    // sharp ne lit pas les photos HEIC des iPhone, reconnaissables au « ftyp » de leur en-tête.
    if (donnees.toString("latin1", 4, 8) !== "ftyp") throw erreur;
    return enWebp(await lireHeic(donnees));
  }
}

async function lireHeic(donnees: Buffer): Promise<Sharp> {
  const { default: decodeur } = await import("heic-decode");
  const images = await decodeur.all({ buffer: donnees });
  try {
    const photo = images[0];
    if (!photo || photo.width * photo.height > PIXELS_MAX) throw new Error("Photo HEIC refusée");
    const { width, height, data } = await photo.decode();
    return sharp(data, { raw: { width, height, channels: 4 } });
  } finally {
    images.dispose();
  }
}

import { TAILLE_MAX_IMAGE } from "@restoeat/shared";
import { tailleExport, zoneVisible, type Cadre, type Format } from "./recadrage";

export interface ImageChargee {
  /** Adresse locale (blob:), à libérer avec `URL.revokeObjectURL`. */
  url: string;
  element: HTMLImageElement;
  largeur: number;
  hauteur: number;
}

/** Ouvre une image dans le navigateur, déjà tournée dans le bon sens (photos de téléphone). */
export async function chargerImage(source: Blob): Promise<ImageChargee> {
  const url = URL.createObjectURL(source);
  const element = new Image();
  element.src = url;
  try {
    await element.decode();
  } catch (erreur) {
    URL.revokeObjectURL(url);
    throw erreur;
  }
  return { url, element, largeur: element.naturalWidth, hauteur: element.naturalHeight };
}

function encoder(toile: HTMLCanvasElement, type: string, qualite?: number): Promise<Blob> {
  return new Promise((resoudre, rejeter) =>
    toile.toBlob(
      (blob) => (blob ? resoudre(blob) : rejeter(new Error("Export impossible"))),
      type,
      qualite,
    ),
  );
}

function dessiner(image: ImageChargee, format: Format, cadre: Cadre, fondBlanc: boolean) {
  const zone = zoneVisible(image, format, cadre);
  const taille = tailleExport(image, format, cadre);
  const echelle = taille.largeur / zone.largeur;
  const toile = document.createElement("canvas");
  toile.width = taille.largeur;
  toile.height = taille.hauteur;
  const contexte = toile.getContext("2d");
  if (!contexte) throw new Error("Canvas indisponible");
  if (fondBlanc) {
    contexte.fillStyle = "#ffffff";
    contexte.fillRect(0, 0, toile.width, toile.height);
  }
  contexte.imageSmoothingQuality = "high";
  contexte.drawImage(
    image.element,
    -zone.x * echelle,
    -zone.y * echelle,
    image.largeur * echelle,
    image.hauteur * echelle,
  );
  return toile;
}

/**
 * Produit le fichier recadré, toujours sous la limite d'envoi. Un logo PNG ou WebP reste en PNG
 * pour garder sa transparence ; le reste part en JPEG, bien plus léger pour une photo.
 */
export async function exporterRecadrage(
  image: ImageChargee,
  source: File,
  format: Format,
  cadre: Cadre,
): Promise<File> {
  const nom = source.name.replace(/\.[^.]+$/, "") || "image";
  if (format.marges && source.type !== "image/jpeg") {
    const png = await encoder(dessiner(image, format, cadre, false), "image/png");
    if (png.size <= TAILLE_MAX_IMAGE) return new File([png], `${nom}.png`, { type: "image/png" });
  }
  const toile = dessiner(image, format, cadre, true);
  for (const qualite of [0.9, 0.8, 0.65, 0.5]) {
    const jpeg = await encoder(toile, "image/jpeg", qualite);
    if (jpeg.size <= TAILLE_MAX_IMAGE) {
      return new File([jpeg], `${nom}.jpg`, { type: "image/jpeg" });
    }
  }
  throw new Error("Image trop lourde");
}

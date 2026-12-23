import { IMAGES_ACCEPTEES } from "@restoeat/shared";

const COTE_MAX = 800;

/**
 * Allège une photo dans le navigateur avant l'envoi : une photo de téléphone dépasse souvent la
 * limite de 2 Mo alors qu'une vignette suffit. Les formats refusés sont laissés tels quels, le
 * serveur répond alors avec le bon message.
 */
export async function reduireImage(fichier: File): Promise<File> {
  if (!(IMAGES_ACCEPTEES as readonly string[]).includes(fichier.type)) return fichier;
  const url = URL.createObjectURL(fichier);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const echelle = Math.min(1, COTE_MAX / Math.max(image.naturalWidth, image.naturalHeight));
    const toile = document.createElement("canvas");
    toile.width = Math.max(1, Math.round(image.naturalWidth * echelle));
    toile.height = Math.max(1, Math.round(image.naturalHeight * echelle));
    const contexte = toile.getContext("2d");
    if (!contexte) return fichier;
    // Le JPEG n'a pas de transparence : fond blanc plutôt que noir.
    contexte.fillStyle = "#ffffff";
    contexte.fillRect(0, 0, toile.width, toile.height);
    contexte.imageSmoothingQuality = "high";
    contexte.drawImage(image, 0, 0, toile.width, toile.height);
    const blob = await new Promise<Blob | null>((resoudre) =>
      toile.toBlob(resoudre, "image/jpeg", 0.85),
    );
    return blob ? new File([blob], "categorie.jpg", { type: "image/jpeg" }) : fichier;
  } finally {
    URL.revokeObjectURL(url);
  }
}

import "server-only";
import { randomUUID } from "node:crypto";
import { IMAGES_ACCEPTEES, TAILLE_MAX_IMAGE } from "@restoeat/shared";
import { creerClientServeur } from "@/lib/supabase/serveur";

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/**
 * Envoie l'image choisie dans le dossier du restaurant (bucket « images ») ;
 * chemin null si aucune image n'a été choisie.
 */
export async function envoyerImage(
  restaurantId: string,
  fichier: FormDataEntryValue | null,
  dossier: "produits" | "vitrine" | "categories" = "produits",
): Promise<{ chemin: string | null } | { erreur: string }> {
  if (!(fichier instanceof File) || fichier.size === 0) return { chemin: null };
  if (!(IMAGES_ACCEPTEES as readonly string[]).includes(fichier.type)) {
    return { erreur: "Image refusée : choisissez une photo JPEG, PNG ou WebP." };
  }
  if (fichier.size > TAILLE_MAX_IMAGE) return { erreur: "Image trop lourde : 2 Mo au maximum." };
  const chemin = `${restaurantId}/${dossier}/${randomUUID()}.${EXTENSIONS[fichier.type]}`;
  const supabase = await creerClientServeur();
  const { error } = await supabase.storage
    .from("images")
    .upload(chemin, fichier, { contentType: fichier.type, upsert: false });
  if (error) return { erreur: "L'image n'a pas pu être envoyée. Réessayez." };
  return { chemin };
}

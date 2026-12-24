import "server-only";
import { randomUUID } from "node:crypto";
import { TAILLE_MAX_IMAGE } from "@restoeat/shared";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { convertirEnWebp } from "./convertir-image";

/**
 * Envoie l'image choisie dans le dossier du restaurant (bucket « images »), toujours en WebP ;
 * chemin null si aucune image n'a été choisie.
 */
export async function envoyerImage(
  restaurantId: string,
  fichier: FormDataEntryValue | null,
  dossier: "produits" | "vitrine" | "articles" | "categories" = "produits",
): Promise<{ chemin: string | null } | { erreur: string }> {
  if (!(fichier instanceof File) || fichier.size === 0) return { chemin: null };
  if (fichier.size > TAILLE_MAX_IMAGE) return { erreur: "Image trop lourde : 3 Mo au maximum." };
  let image: Buffer;
  try {
    image = await convertirEnWebp(
      Buffer.from(await fichier.arrayBuffer()),
      dossier === "vitrine" ? 1600 : 1000,
    );
  } catch {
    return { erreur: "Image refusée : ce fichier n'est pas une photo lisible." };
  }
  const chemin = `${restaurantId}/${dossier}/${randomUUID()}.webp`;
  const supabase = await creerClientServeur();
  const { error } = await supabase.storage
    .from("images")
    .upload(chemin, image, { contentType: "image/webp", upsert: false });
  if (error) return { erreur: "L'image n'a pas pu être envoyée. Réessayez." };
  return { chemin };
}

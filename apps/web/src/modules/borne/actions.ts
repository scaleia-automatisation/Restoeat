"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { erreurSimple, type EtatFormulaire } from "@/lib/formulaire";
import { creerClientServeur } from "@/lib/supabase/serveur";

/** Imprimante qui sort les tickets de la borne ; vide : choisie automatiquement. */
export async function choisirImprimanteBorne(
  restaurantId: string,
  slug: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const choix = z.union([z.literal(""), z.uuid()]).safeParse(formData.get("imprimante"));
  if (!choix.success) return erreurSimple("DONNEES_INVALIDES", "Choisissez une imprimante.");
  const supabase = await creerClientServeur();
  // La RLS réserve cette ligne à ceux qui gèrent le matériel.
  const { data, error } = await supabase
    .from("bornes")
    .update({ imprimante_id: choix.data || null })
    .eq("restaurant_id", restaurantId)
    .select("restaurant_id");
  if (error || !data?.length) {
    return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible.");
  }
  revalidatePath(`/app/${slug}/ecrans`);
  return { ok: true, message: "Imprimante de la borne enregistrée." };
}

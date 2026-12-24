"use server";

import { revalidatePath } from "next/cache";
import { MOTIF_CODE_PROMO, schemaCodePromo } from "@restoeat/shared";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";
import {
  erreurSimple,
  erreurValidation,
  valeursSaisies,
  type EtatFormulaire,
} from "@/lib/formulaire";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { mesPermissions, restaurantParId } from "@/modules/restaurants/requetes";

export type ResultatCodePromo = { ok: true; pourcentage: number } | { ok: false; message: string };

/** Vérifie un code saisi dans le panier (caisse, vitrine, borne). La base revérifie à la validation. */
export async function verifierCodePromo(
  restaurantId: string,
  code: string,
): Promise<ResultatCodePromo> {
  if (!MOTIF_CODE_PROMO.test(code)) return { ok: false, message: "Le code promo a 4 chiffres." };
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("verifier_code_promo", {
    restaurant: restaurantId,
    code_saisi: code,
  });
  const resultat = data as { pourcentage?: number; erreur?: string } | null;
  if (error || !resultat) {
    return { ok: false, message: "Vérification impossible. Réessayez." };
  }
  return resultat.pourcentage
    ? { ok: true, pourcentage: resultat.pourcentage }
    : { ok: false, message: `${resultat.erreur ?? "Code promo inconnu"}.` };
}

async function restaurantModifiable(restaurantId: string) {
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) return null;
  const [restaurant, permissions] = await Promise.all([
    restaurantParId(restaurantId),
    mesPermissions(restaurantId),
  ]);
  return restaurant && (permissions as string[]).includes("parametres.modifier")
    ? restaurant
    : null;
}

export async function creerCodePromo(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["code", "pourcentage", "debut", "fin"]);
  const analyse = schemaCodePromo.safeParse({
    code: formData.get("code") ?? "",
    pourcentage: formData.get("pourcentage") ?? "",
    debut: formData.get("debut") ?? "",
    fin: formData.get("fin") ?? "",
  });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) {
    return erreurSimple(
      "ACCES_REFUSE",
      "Vous n'avez pas le droit de créer un code promo.",
      valeurs,
    );
  }
  const { code, pourcentage, debut, fin } = analyse.data;
  const supabase = await creerClientServeur();
  const { error } = await supabase
    .from("codes_promo")
    .insert({ restaurant_id: restaurantId, code, pourcentage, debut_le: debut, fin_le: fin });
  if (error) {
    return erreurSimple(
      "DONNEES_INVALIDES",
      error.code === "23505"
        ? `Le code ${code} existe déjà : choisissez-en un autre, ou supprimez l'ancien.`
        : "Code promo non enregistré. Réessayez.",
      valeurs,
    );
  }
  revalidatePath(`/app/${restaurant.slug}/parametres`);
  return { ok: true, message: `Code promo ${code} créé : ${pourcentage} % de réduction.` };
}

export async function basculerCodePromo(
  restaurantId: string,
  promoId: string,
  actif: boolean,
): Promise<void> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase
    .from("codes_promo")
    .update({ actif })
    .eq("id", promoId)
    .eq("restaurant_id", restaurantId);
  revalidatePath(`/app/${restaurant.slug}/parametres`);
}

/** Les commandes déjà passées gardent leur réduction et le code écrit dessus. */
export async function supprimerCodePromo(restaurantId: string, promoId: string): Promise<void> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase.from("codes_promo").delete().eq("id", promoId).eq("restaurant_id", restaurantId);
  revalidatePath(`/app/${restaurant.slug}/parametres`);
}

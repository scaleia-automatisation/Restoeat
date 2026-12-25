"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { schemaNomSimple } from "@restoeat/shared";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";
import { erreurSimple, erreurValidation, type EtatFormulaire } from "@/lib/formulaire";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { mesPermissions, restaurantParId } from "@/modules/restaurants/requetes";

const REFUS = "Vous n'avez pas le droit de modifier le catalogue.";

/** Chemin du catalogue si la personne peut le modifier, sinon null. */
async function catalogueModifiable(restaurantId: string): Promise<string | null> {
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) return null;
  const [restaurant, permissions] = await Promise.all([
    restaurantParId(restaurantId),
    mesPermissions(restaurantId),
  ]);
  if (!restaurant || !permissions.includes("catalogue.modifier")) return null;
  return `/app/${restaurant.slug}/catalogue`;
}

/** Montre les refus de la base écrits pour la personne (formule, limite de 15 étapes). */
function messageBase(message: string, defaut: string): string {
  return message.includes("formule Premium") || message.includes("15 étapes") ? message : defaut;
}

/** Enregistre toute la configuration d'un produit ; un nom déjà pris renvoie le code CONFLIT (R5.17). */
export async function enregistrerModele(
  restaurantId: string,
  produitId: string,
  nom: string,
  remplacer: boolean,
): Promise<EtatFormulaire> {
  const analyse = schemaNomSimple.safeParse({ nom });
  if (!analyse.success) return erreurValidation(analyse.error);
  const chemin = await catalogueModifiable(restaurantId);
  if (!chemin) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("enregistrer_modele_produit", {
    produit: produitId,
    nom_modele: analyse.data.nom,
    remplacer,
  });
  if (error?.code === "23505") {
    return erreurSimple("CONFLIT", `Un modèle « ${analyse.data.nom} » existe déjà.`);
  }
  if (error) {
    return erreurSimple(
      "SERVICE_INDISPONIBLE",
      messageBase(error.message, "Enregistrement impossible. Réessayez."),
    );
  }
  revalidatePath(chemin, "layout");
  return {
    ok: true,
    message: `Modèle « ${analyse.data.nom} » enregistré. Ouvrez un autre produit pour l'importer.`,
  };
}

/** Applique un modèle au produit, puis recharge sa fiche avec les nouvelles valeurs (R5.17). */
export async function importerModele(
  restaurantId: string,
  produitId: string,
  modeleId: string,
): Promise<EtatFormulaire> {
  if (!z.uuid().safeParse(modeleId).success) {
    return erreurSimple("DONNEES_INVALIDES", "Choisissez un modèle.");
  }
  const chemin = await catalogueModifiable(restaurantId);
  if (!chemin) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const { data: ignores, error } = await supabase.rpc("importer_modele_produit", {
    modele: modeleId,
    produit: produitId,
  });
  if (error) {
    return erreurSimple(
      "SERVICE_INDISPONIBLE",
      messageBase(error.message, "Import impossible. Rechargez la page et réessayez."),
    );
  }
  revalidatePath(chemin, "layout");
  // L'instant rend l'adresse unique : la fiche repart des valeurs importées, même au deuxième import.
  redirect(`${chemin}/produits/${produitId}?importe=${Date.now()}&ignores=${Number(ignores)}`);
}

export async function renommerModele(
  restaurantId: string,
  modeleId: string,
  nom: string,
): Promise<EtatFormulaire> {
  const analyse = schemaNomSimple.safeParse({ nom });
  if (!analyse.success) return erreurValidation(analyse.error);
  const chemin = await catalogueModifiable(restaurantId);
  if (!chemin) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const { data: homonymes } = await supabase
    .from("configurations_produits")
    .select("id")
    .eq("restaurant_id", restaurantId)
    .neq("id", modeleId)
    .ilike("nom", analyse.data.nom.replace(/[%_\\]/g, "\\$&"));
  if (homonymes?.length) {
    return erreurSimple("CONFLIT", `Un modèle « ${analyse.data.nom} » existe déjà.`);
  }
  const { data, error } = await supabase
    .from("configurations_produits")
    .update({ nom: analyse.data.nom })
    .eq("id", modeleId)
    .eq("restaurant_id", restaurantId)
    .select("id");
  if (error || !data?.length) {
    return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Rechargez la page.");
  }
  revalidatePath(chemin, "layout");
  return { ok: true };
}

/** Supprime un modèle ; les produits qui l'ont importé ne changent pas. */
export async function supprimerModele(
  restaurantId: string,
  modeleId: string,
): Promise<EtatFormulaire> {
  const chemin = await catalogueModifiable(restaurantId);
  if (!chemin) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const { error } = await supabase
    .from("configurations_produits")
    .delete()
    .eq("id", modeleId)
    .eq("restaurant_id", restaurantId);
  if (error) return erreurSimple("SERVICE_INDISPONIBLE", "Suppression impossible. Réessayez.");
  revalidatePath(chemin, "layout");
  return { ok: true };
}

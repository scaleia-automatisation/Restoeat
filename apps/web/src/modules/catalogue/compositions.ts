"use server";

import { revalidatePath } from "next/cache";
import { schemaChoix, schemaEtape, schemaNomSimple, schemaVariante } from "@restoeat/shared";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";
import {
  donneesFormulaire,
  erreurSimple,
  erreurValidation,
  valeursSaisies,
  type EtatFormulaire,
} from "@/lib/formulaire";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { mesPermissions, restaurantParId } from "@/modules/restaurants/requetes";

const REFUS = "Vous n'avez pas le droit de modifier le catalogue.";

async function contexteProduit(restaurantId: string, produitId: string) {
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) return null;
  const [restaurant, permissions] = await Promise.all([
    restaurantParId(restaurantId),
    mesPermissions(restaurantId),
  ]);
  if (!restaurant || !permissions.includes("catalogue.modifier")) return null;
  return { restaurant, chemin: `/app/${restaurant.slug}/catalogue/produits/${produitId}` };
}

/** Traduit les refus de la base (formule, limite de 15 étapes). */
function messageBase(message: string | undefined, defaut: string): string {
  if (!message) return defaut;
  if (
    message.includes("formule Premium") ||
    message.includes("formule Essentiel") ||
    message.includes("15 étapes")
  ) {
    return message;
  }
  return defaut;
}

export async function ajouterEtape(
  restaurantId: string,
  produitId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, [
    "titre",
    "description",
    "type",
    "obligatoire",
    "choixMin",
    "choixMax",
  ]);
  const analyse = schemaEtape.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const contexte = await contexteProduit(restaurantId, produitId);
  if (!contexte) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("ajouter_etape", {
    produit: produitId,
    type_etape: analyse.data.type,
    titre_etape: analyse.data.titre,
    description_etape: analyse.data.description,
    est_obligatoire: analyse.data.obligatoire,
    minimum: analyse.data.choixMin ?? 0,
    maximum: analyse.data.choixMax,
  });
  if (error) {
    return erreurSimple(
      "ACCES_REFUSE",
      messageBase(error.message, "Ajout impossible. Réessayez."),
      valeurs,
    );
  }
  revalidatePath(contexte.chemin);
  return { ok: true, message: `Étape « ${analyse.data.titre} » ajoutée.` };
}

export async function supprimerEtape(restaurantId: string, produitId: string, etapeId: string) {
  const contexte = await contexteProduit(restaurantId, produitId);
  if (!contexte) return;
  const supabase = await creerClientServeur();
  await supabase.from("etapes_composition").delete().eq("id", etapeId).eq("produit_id", produitId);
  revalidatePath(contexte.chemin);
}

export async function deplacerEtape(
  restaurantId: string,
  produitId: string,
  etapeId: string,
  sens: -1 | 1,
) {
  const contexte = await contexteProduit(restaurantId, produitId);
  if (!contexte) return;
  const supabase = await creerClientServeur();
  await supabase.rpc("deplacer_etape", { etape: etapeId, sens });
  revalidatePath(contexte.chemin);
}

export async function ajouterChoix(
  restaurantId: string,
  produitId: string,
  etapeId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, [
    "nom",
    "prixSupplement",
    "quantiteMax",
    "produitLieId",
  ]);
  const contexte = await contexteProduit(restaurantId, produitId);
  if (!contexte) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const analyse = schemaChoix(contexte.restaurant.devise).safeParse({
    produitLieId: "",
    quantiteMax: "",
    ...donneesFormulaire(formData),
  });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const supabase = await creerClientServeur();
  const { count } = await supabase
    .from("choix_composition")
    .select("id", { count: "exact", head: true })
    .eq("etape_id", etapeId);
  const { error } = await supabase.from("choix_composition").insert({
    restaurant_id: restaurantId,
    etape_id: etapeId,
    nom: analyse.data.nom,
    prix_supplement: analyse.data.prixSupplement,
    quantite_max: analyse.data.quantiteMax,
    produit_lie_id: analyse.data.produitLieId,
    position: (count ?? 0) + 1,
  });
  if (error) {
    return erreurSimple(
      "ACCES_REFUSE",
      messageBase(error.message, "Ajout impossible. Réessayez."),
      valeurs,
    );
  }
  revalidatePath(contexte.chemin);
  return { ok: true, message: `« ${analyse.data.nom} » ajouté.` };
}

export async function supprimerChoix(restaurantId: string, produitId: string, choixId: string) {
  const contexte = await contexteProduit(restaurantId, produitId);
  if (!contexte) return;
  const supabase = await creerClientServeur();
  await supabase
    .from("choix_composition")
    .delete()
    .eq("id", choixId)
    .eq("restaurant_id", restaurantId);
  revalidatePath(contexte.chemin);
}

export async function ajouterVariante(
  restaurantId: string,
  produitId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["nom", "prix"]);
  const contexte = await contexteProduit(restaurantId, produitId);
  if (!contexte) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const analyse = schemaVariante(contexte.restaurant.devise).safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const supabase = await creerClientServeur();
  const { count } = await supabase
    .from("variantes_produits")
    .select("id", { count: "exact", head: true })
    .eq("produit_id", produitId);
  const { error } = await supabase.from("variantes_produits").insert({
    restaurant_id: restaurantId,
    produit_id: produitId,
    nom: analyse.data.nom,
    prix: analyse.data.prix,
    position: (count ?? 0) + 1,
  });
  if (error) {
    return erreurSimple(
      "ACCES_REFUSE",
      messageBase(error.message, "Ajout impossible. Réessayez."),
      valeurs,
    );
  }
  revalidatePath(contexte.chemin);
  return { ok: true, message: `Variante « ${analyse.data.nom} » ajoutée.` };
}

export async function supprimerVariante(
  restaurantId: string,
  produitId: string,
  varianteId: string,
) {
  const contexte = await contexteProduit(restaurantId, produitId);
  if (!contexte) return;
  const supabase = await creerClientServeur();
  await supabase
    .from("variantes_produits")
    .delete()
    .eq("id", varianteId)
    .eq("produit_id", produitId);
  revalidatePath(contexte.chemin);
}

/** Ajoute un ingrédient au produit, en le créant s'il n'existe pas encore dans le restaurant. */
export async function ajouterIngredient(
  restaurantId: string,
  produitId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["nom"]);
  const analyse = schemaNomSimple.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const contexte = await contexteProduit(restaurantId, produitId);
  if (!contexte) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const supabase = await creerClientServeur();
  const { data: existants } = await supabase
    .from("ingredients")
    .select("id, nom")
    .eq("restaurant_id", restaurantId)
    .ilike("nom", analyse.data.nom.replace(/[%_\\]/g, "\\$&"));
  let ingredientId = existants?.[0]?.id as string | undefined;
  if (!ingredientId) {
    const { data, error } = await supabase
      .from("ingredients")
      .insert({ restaurant_id: restaurantId, nom: analyse.data.nom })
      .select("id")
      .single();
    if (error || !data) {
      return erreurSimple(
        "ACCES_REFUSE",
        messageBase(error?.message, "Ajout impossible."),
        valeurs,
      );
    }
    ingredientId = data.id as string;
  }
  const { error } = await supabase
    .from("ingredients_produits")
    .upsert(
      { restaurant_id: restaurantId, produit_id: produitId, ingredient_id: ingredientId },
      { onConflict: "produit_id,ingredient_id", ignoreDuplicates: true },
    );
  if (error)
    return erreurSimple("ACCES_REFUSE", messageBase(error.message, "Ajout impossible."), valeurs);
  revalidatePath(contexte.chemin);
  return { ok: true, message: `Ingrédient « ${analyse.data.nom} » ajouté.` };
}

export async function retirerIngredient(
  restaurantId: string,
  produitId: string,
  ingredientId: string,
) {
  const contexte = await contexteProduit(restaurantId, produitId);
  if (!contexte) return;
  const supabase = await creerClientServeur();
  await supabase
    .from("ingredients_produits")
    .delete()
    .eq("produit_id", produitId)
    .eq("ingredient_id", ingredientId);
  revalidatePath(contexte.chemin);
}

export async function creerModele(
  restaurantId: string,
  produitId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["nom"]);
  const analyse = schemaNomSimple.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const contexte = await contexteProduit(restaurantId, produitId);
  if (!contexte) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("creer_modele_depuis_produit", {
    produit: produitId,
    nom_modele: analyse.data.nom,
  });
  if (error)
    return erreurSimple(
      "ACCES_REFUSE",
      messageBase(error.message, "Enregistrement impossible."),
      valeurs,
    );
  revalidatePath(contexte.chemin);
  return { ok: true, message: `Modèle « ${analyse.data.nom} » enregistré.` };
}

export async function appliquerModele(
  restaurantId: string,
  produitId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const modeleId = String(formData.get("modeleId") ?? "");
  const contexte = await contexteProduit(restaurantId, produitId);
  if (!contexte) return erreurSimple("ACCES_REFUSE", REFUS);
  if (!/^[0-9a-f-]{36}$/.test(modeleId))
    return erreurSimple("DONNEES_INVALIDES", "Choisissez un modèle.");
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("appliquer_modele", {
    modele: modeleId,
    produits: [produitId],
  });
  if (error)
    return erreurSimple("ACCES_REFUSE", messageBase(error.message, "Application impossible."));
  revalidatePath(contexte.chemin);
  return { ok: true, message: "Modèle appliqué : ses étapes ont été copiées dans ce produit." };
}

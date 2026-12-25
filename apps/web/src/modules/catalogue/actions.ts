"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { schemaCategorie, schemaProduit } from "@restoeat/shared";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";
import {
  donneesFormulaire,
  erreurSimple,
  erreurValidation,
  valeursSaisies,
  type EtatFormulaire,
} from "@/lib/formulaire";
import { deplacer } from "@/lib/ordre";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { envoyerImage } from "@/modules/catalogue/images";
import { mesPermissions, restaurantParId } from "@/modules/restaurants/requetes";

const REFUS = "Vous n'avez pas le droit de modifier le catalogue.";

/** Restaurant accessible avec la permission « catalogue.modifier », sinon null. */
async function restaurantModifiable(restaurantId: string) {
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) redirect("/connexion?suivant=/app");
  const [restaurant, permissions] = await Promise.all([
    restaurantParId(restaurantId),
    mesPermissions(restaurantId),
  ]);
  if (!restaurant || !permissions.includes("catalogue.modifier")) return null;
  return restaurant;
}

function cheminCatalogue(slug: string) {
  return `/app/${slug}/catalogue`;
}

// -----------------------------------------------------------------------------
// Catégories
// -----------------------------------------------------------------------------
export async function creerCategorie(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["nom"]);
  const analyse = schemaCategorie.safeParse({ ...donneesFormulaire(formData), actif: "on" });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);

  const supabase = await creerClientServeur();
  const { count } = await supabase
    .from("categories")
    .select("id", { count: "exact", head: true })
    .eq("restaurant_id", restaurantId);
  const { error } = await supabase.from("categories").insert({
    restaurant_id: restaurantId,
    nom: analyse.data.nom,
    description: analyse.data.description,
    temps_preparation_minutes: analyse.data.tempsPreparation,
    position: (count ?? 0) + 1,
  });
  if (error)
    return erreurSimple("SERVICE_INDISPONIBLE", "Création impossible. Réessayez.", valeurs);
  revalidatePath(cheminCatalogue(restaurant.slug));
  return { ok: true, message: `Catégorie « ${analyse.data.nom} » ajoutée.` };
}

export async function modifierCategorie(
  restaurantId: string,
  categorieId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["nom", "description", "tempsPreparation"]);
  const analyse = schemaCategorie.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);

  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("categories")
    .update({
      nom: analyse.data.nom,
      description: analyse.data.description,
      temps_preparation_minutes: analyse.data.tempsPreparation,
      actif: analyse.data.actif,
    })
    .eq("id", categorieId)
    .eq("restaurant_id", restaurantId)
    .select("id");
  if (error || !data?.length) {
    return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Réessayez.", valeurs);
  }
  revalidatePath(cheminCatalogue(restaurant.slug));
  return { ok: true, message: "Catégorie enregistrée.", valeurs };
}

/** Remplace l'image d'une catégorie, ou la retire quand aucun fichier n'est envoyé. */
export async function modifierImageCategorie(
  restaurantId: string,
  categorieId: string,
  formData: FormData,
): Promise<EtatFormulaire> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS);

  const image = await envoyerImage(restaurantId, formData.get("image"), "categories");
  if ("erreur" in image) return erreurSimple("DONNEES_INVALIDES", image.erreur);

  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("categories")
    .update({ image_chemin: image.chemin })
    .eq("id", categorieId)
    .eq("restaurant_id", restaurantId)
    .select("id");
  if (error || !data?.length) {
    return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Réessayez.");
  }
  revalidatePath(cheminCatalogue(restaurant.slug));
  return { ok: true };
}

export async function supprimerCategorie(
  restaurantId: string,
  categorieId: string,
): Promise<EtatFormulaire> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const { error } = await supabase
    .from("categories")
    .delete()
    .eq("id", categorieId)
    .eq("restaurant_id", restaurantId);
  if (error) {
    return erreurSimple(
      "CONFLIT",
      error.message.includes("encore des produits")
        ? "Cette catégorie contient encore des produits : déplacez-les ou archivez-les d'abord."
        : "Suppression impossible. Réessayez.",
    );
  }
  revalidatePath(cheminCatalogue(restaurant.slug));
  return { ok: true, message: "Catégorie supprimée." };
}

export async function deplacerCategorie(
  restaurantId: string,
  categorieId: string,
  sens: "haut" | "bas",
): Promise<void> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("categories")
    .select("id")
    .eq("restaurant_id", restaurantId)
    .order("position")
    .order("nom");
  const ordre = deplacer(
    (data ?? []).map((ligne) => ligne.id as string),
    categorieId,
    sens,
  );
  if (ordre) await supabase.rpc("ordonner_categories", { restaurant: restaurantId, ordre });
  revalidatePath(cheminCatalogue(restaurant.slug));
}

export async function deplacerProduit(
  restaurantId: string,
  produitId: string,
  sens: "haut" | "bas",
): Promise<void> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  const { data: produit } = await supabase
    .from("produits")
    .select("categorie_id")
    .eq("id", produitId)
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (!produit) return;
  let requete = supabase
    .from("produits")
    .select("id")
    .eq("restaurant_id", restaurantId)
    .is("archive_le", null);
  requete = produit.categorie_id
    ? requete.eq("categorie_id", produit.categorie_id)
    : requete.is("categorie_id", null);
  const { data } = await requete.order("position").order("nom");
  const ordre = deplacer(
    (data ?? []).map((ligne) => ligne.id as string),
    produitId,
    sens,
  );
  if (ordre) await supabase.rpc("ordonner_produits", { restaurant: restaurantId, ordre });
  revalidatePath(cheminCatalogue(restaurant.slug));
}

// -----------------------------------------------------------------------------
// Produits
// -----------------------------------------------------------------------------
const CHAMPS_PRODUIT = [
  "nom",
  "description",
  "composition",
  "categorieId",
  "prix",
  "tvaSurPlace",
  "tvaEmporter",
  "tempsPreparation",
  "allergenes",
  "actif",
  "imprimeEtiquette",
] as const;

/** Dit où le produit est visible une fois enregistré (R5.14). */
async function messageProduitEnregistre(restaurantId: string, produitId: string): Promise<string> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("produits")
    // Deux liens existent entre produits et restaurants (produit vedette) : on nomme celui voulu.
    .select(
      "actif, visible_marketplace, categories(actif), restaurants!produits_restaurant_id_fkey(presence_marketplace)",
    )
    .eq("id", produitId)
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  const categorie = data?.categories as unknown as { actif: boolean } | null;
  const restaurant = data?.restaurants as unknown as { presence_marketplace: string } | null;
  if (!data) return "Produit enregistré.";
  if (!data.actif) return "Produit enregistré. Il n'est pas en vente pour le moment.";
  if (!data.visible_marketplace)
    return "Produit enregistré. Il est visible à la caisse et sur la borne.";
  if (restaurant?.presence_marketplace === "aucune")
    return "Produit enregistré. Il apparaîtra sur la marketplace dès que votre restaurant y sera visible (menu « Marketplace »).";
  if (categorie && !categorie.actif)
    return "Produit enregistré. Il apparaîtra sur la marketplace dès que sa catégorie sera affichée.";
  return "Produit enregistré et en ligne : caisse, borne et marketplace.";
}

export async function enregistrerProduit(
  restaurantId: string,
  produitId: string | null,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  // Une case par allergène : elles sont réunies en une seule liste.
  formData.set("allergenes", formData.getAll("allergenes").join(", "));
  const valeurs = valeursSaisies(formData, CHAMPS_PRODUIT);
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const donnees = donneesFormulaire(formData);
  delete donnees.image;
  const analyse = schemaProduit(restaurant.devise).safeParse(donnees);
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);

  const image = await envoyerImage(restaurantId, formData.get("image"));
  if ("erreur" in image) {
    return {
      ok: false,
      erreur: {
        code: "DONNEES_INVALIDES",
        message: "Certaines informations sont à corriger.",
        champs: { image: image.erreur },
      },
      valeurs,
    };
  }

  const produit = analyse.data;
  const publier = produit.miseEnLigne === "oui";
  if (publier) valeurs.actif = "on";
  const colonnes = {
    categorie_id: produit.categorieId,
    nom: produit.nom,
    description: produit.description,
    composition: produit.composition,
    prix: produit.prix,
    tva_sur_place_pdm: produit.tvaSurPlace,
    tva_emporter_pdm: produit.tvaEmporter,
    temps_preparation_minutes: produit.tempsPreparation,
    allergenes: produit.allergenes,
    // Mettre en ligne remet aussi le produit en vente : il est alors visible partout.
    actif: produit.actif || publier,
    ...(produit.miseEnLigne ? { visible_marketplace: publier } : {}),
    imprime_etiquette: produit.imprimeEtiquette,
    ...(image.chemin ? { image_chemin: image.chemin } : {}),
    ...(formData.get("retirerImage") === "on" && !image.chemin ? { image_chemin: null } : {}),
  };

  const supabase = await creerClientServeur();
  if (produitId) {
    const { data, error } = await supabase
      .from("produits")
      .update(colonnes)
      .eq("id", produitId)
      .eq("restaurant_id", restaurantId)
      .is("archive_le", null)
      .select("id");
    if (error || !data?.length) {
      return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Réessayez.", valeurs);
    }
    revalidatePath(cheminCatalogue(restaurant.slug), "layout");
    return {
      ok: true,
      message: await messageProduitEnregistre(restaurantId, produitId),
      valeurs,
    };
  }

  const { count } = await supabase
    .from("produits")
    .select("id", { count: "exact", head: true })
    .eq("restaurant_id", restaurantId);
  const { error } = await supabase.from("produits").insert({
    restaurant_id: restaurantId,
    position: (count ?? 0) + 1,
    visible_marketplace: false,
    ...colonnes,
  });
  if (error)
    return erreurSimple("SERVICE_INDISPONIBLE", "Création impossible. Réessayez.", valeurs);
  revalidatePath(cheminCatalogue(restaurant.slug), "layout");
  redirect(`${cheminCatalogue(restaurant.slug)}?ajoute=1`);
}

export async function dupliquerProduit(restaurantId: string, produitId: string): Promise<void> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  const { data: copie, error } = await supabase.rpc("dupliquer_produit", { produit: produitId });
  if (error || typeof copie !== "string") return;
  revalidatePath(cheminCatalogue(restaurant.slug), "layout");
  redirect(`${cheminCatalogue(restaurant.slug)}/produits/${copie}?copie=1`);
}

/** Archive un produit : il disparaît de la carte mais reste dans l'historique (R5.9). */
export async function archiverProduit(restaurantId: string, produitId: string): Promise<void> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase
    .from("produits")
    .update({ actif: false, archive_le: new Date().toISOString() })
    .eq("id", produitId)
    .eq("restaurant_id", restaurantId);
  revalidatePath(cheminCatalogue(restaurant.slug), "layout");
  redirect(`${cheminCatalogue(restaurant.slug)}?archive=1`);
}

/** Remet un produit archivé en vente, avec sa photo, ses étapes et ses réglages (R5.9). */
export async function restaurerProduit(restaurantId: string, produitId: string): Promise<void> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("produits")
    .update({ actif: true, archive_le: null })
    .eq("id", produitId)
    .eq("restaurant_id", restaurantId)
    .not("archive_le", "is", null)
    .select("id");
  revalidatePath(cheminCatalogue(restaurant.slug), "layout");
  const retour = error || !data?.length ? "erreur=1" : "restaure=1";
  redirect(`${cheminCatalogue(restaurant.slug)}/archives?${retour}`);
}

/**
 * Supprime un produit pour toujours ; les commandes passées gardent son nom et son prix (R5.22).
 * La base refuse s'il est dans une commande en cours ou proposé dans un menu.
 */
export async function supprimerProduit(
  restaurantId: string,
  produitId: string,
  retour: "catalogue" | "archives",
): Promise<EtatFormulaire> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("supprimer_produit", { produit: produitId });
  if (error) {
    return erreurSimple(
      "CONFLIT",
      // P0001 : refus écrits pour la personne.
      error.code === "P0001" ? error.message : "Suppression impossible. Réessayez.",
    );
  }
  revalidatePath(cheminCatalogue(restaurant.slug), "layout");
  const page = retour === "archives" ? "/archives" : "";
  redirect(`${cheminCatalogue(restaurant.slug)}${page}?supprime=1`);
}

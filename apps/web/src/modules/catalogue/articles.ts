"use server";

import { revalidatePath } from "next/cache";
import { schemaNomSimple } from "@restoeat/shared";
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
import { envoyerImage } from "./images";

const REFUS = "Vous n'avez pas le droit de modifier le catalogue.";

/** Chemin du catalogue si la personne peut le modifier, sinon null. */
async function cheminModifiable(restaurantId: string): Promise<string | null> {
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) return null;
  const [restaurant, permissions] = await Promise.all([
    restaurantParId(restaurantId),
    mesPermissions(restaurantId),
  ]);
  if (!restaurant || !permissions.includes("catalogue.modifier")) return null;
  return `/app/${restaurant.slug}/catalogue`;
}

function messageBase(erreur: { code?: string; message: string } | null, doublon: string): string {
  if (erreur?.code === "23505") return doublon;
  if (erreur?.message.includes("formule Premium")) return erreur.message;
  return "Enregistrement impossible. Réessayez.";
}

/** Crée un article, ou modifie son nom et sa photo quand `articleId` est donné. */
export async function enregistrerArticle(
  restaurantId: string,
  articleId: string | null,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["nom"]);
  const analyse = schemaNomSimple.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const chemin = await cheminModifiable(restaurantId);
  if (!chemin) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);

  const image = await envoyerImage(restaurantId, formData.get("image"), "articles");
  if ("erreur" in image) return erreurSimple("DONNEES_INVALIDES", image.erreur, valeurs);
  const colonnes = {
    nom: analyse.data.nom,
    ...(image.chemin ? { image_chemin: image.chemin } : {}),
    ...(formData.get("retirerImage") === "on" && !image.chemin ? { image_chemin: null } : {}),
  };

  const supabase = await creerClientServeur();
  const { data, error } = articleId
    ? await supabase
        .from("ingredients")
        .update(colonnes)
        .eq("id", articleId)
        .eq("restaurant_id", restaurantId)
        .select("id")
    : await supabase
        .from("ingredients")
        .insert({ restaurant_id: restaurantId, ...colonnes })
        .select("id");
  if (error || !data?.length) {
    return erreurSimple(
      "ACCES_REFUSE",
      messageBase(error, "Un article porte déjà ce nom."),
      valeurs,
    );
  }
  revalidatePath(chemin, "layout");
  return {
    ok: true,
    message: articleId ? "Article enregistré." : `Article « ${analyse.data.nom} » créé.`,
  };
}

/** Supprime un article : il quitte aussi les groupes et les étapes des produits. */
export async function supprimerArticle(
  restaurantId: string,
  articleId: string,
): Promise<EtatFormulaire> {
  const chemin = await cheminModifiable(restaurantId);
  if (!chemin) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("supprimer_article", { article: articleId });
  if (error) return erreurSimple("ACCES_REFUSE", "Suppression impossible. Réessayez.");
  revalidatePath(chemin, "layout");
  return { ok: true, message: "Article supprimé." };
}

export async function creerGroupe(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["nom"]);
  const analyse = schemaNomSimple.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const chemin = await cheminModifiable(restaurantId);
  if (!chemin) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase
    .from("groupes_articles")
    .insert({ restaurant_id: restaurantId, nom: analyse.data.nom });
  if (error) {
    return erreurSimple(
      "ACCES_REFUSE",
      messageBase(error, "Un groupe porte déjà ce nom."),
      valeurs,
    );
  }
  revalidatePath(chemin, "layout");
  return { ok: true, message: `Groupe « ${analyse.data.nom} » créé.` };
}

/** Supprime un groupe ; ses articles et les étapes déjà configurées ne changent pas. */
export async function supprimerGroupe(
  restaurantId: string,
  groupeId: string,
): Promise<EtatFormulaire> {
  const chemin = await cheminModifiable(restaurantId);
  if (!chemin) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const { error } = await supabase
    .from("groupes_articles")
    .delete()
    .eq("id", groupeId)
    .eq("restaurant_id", restaurantId);
  if (error) return erreurSimple("ACCES_REFUSE", "Suppression impossible. Réessayez.");
  revalidatePath(chemin, "layout");
  return { ok: true, message: "Groupe supprimé." };
}

export async function ajouterAuGroupe(
  restaurantId: string,
  groupeId: string,
  articles: string[],
): Promise<EtatFormulaire> {
  const chemin = await cheminModifiable(restaurantId);
  if (!chemin) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const { error } = await supabase.from("articles_groupes").upsert(
    articles.map((article) => ({
      restaurant_id: restaurantId,
      groupe_id: groupeId,
      ingredient_id: article,
    })),
    { onConflict: "groupe_id,ingredient_id", ignoreDuplicates: true },
  );
  if (error) return erreurSimple("ACCES_REFUSE", messageBase(error, "Déjà dans ce groupe."));
  revalidatePath(chemin, "layout");
  return { ok: true, message: "Articles ajoutés au groupe." };
}

export async function retirerDuGroupe(
  restaurantId: string,
  groupeId: string,
  articleId: string,
): Promise<EtatFormulaire> {
  const chemin = await cheminModifiable(restaurantId);
  if (!chemin) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const { error } = await supabase
    .from("articles_groupes")
    .delete()
    .eq("groupe_id", groupeId)
    .eq("ingredient_id", articleId)
    .eq("restaurant_id", restaurantId);
  if (error) return erreurSimple("ACCES_REFUSE", "Retrait impossible. Réessayez.");
  revalidatePath(chemin, "layout");
  return { ok: true };
}

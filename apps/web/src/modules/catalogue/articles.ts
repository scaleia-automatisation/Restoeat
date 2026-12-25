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
import { nomCopie } from "./nom-copie";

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

/** Résultat d'une duplication : l'identifiant de la copie permet de l'ouvrir aussitôt. */
export type ResultatCopie = { etat: EtatFormulaire; id?: string };

/** Où ranger un article dès sa création. */
export type DestinationArticle = { groupe: string } | { etape: string };

/** Remplace les postes d'un article (R5.24). Renvoie faux si l'enregistrement a échoué. */
async function enregistrerPostes(
  supabase: Awaited<ReturnType<typeof creerClientServeur>>,
  restaurantId: string,
  articleId: string,
  postes: string[],
): Promise<boolean> {
  // Les nouveaux d'abord : une coupure entre les deux étapes ne laisse jamais l'article sans poste.
  if (postes.length > 0) {
    const { error } = await supabase.from("articles_postes").upsert(
      postes.map((poste) => ({
        restaurant_id: restaurantId,
        ingredient_id: articleId,
        poste_id: poste,
      })),
      { onConflict: "ingredient_id,poste_id", ignoreDuplicates: true },
    );
    if (error) return false;
  }
  const retraits = supabase
    .from("articles_postes")
    .delete()
    .eq("ingredient_id", articleId)
    .eq("restaurant_id", restaurantId);
  const { error } = await (postes.length > 0
    ? retraits.not("poste_id", "in", `(${postes.join(",")})`)
    : retraits);
  return !error;
}

/**
 * Crée un article, ou modifie son nom, sa photo et ses postes quand `articleId` est donné. Un nouvel article
 * peut entrer tout de suite dans un groupe ou une étape.
 */
export async function enregistrerArticle(
  restaurantId: string,
  articleId: string | null,
  destination: DestinationArticle | null,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const postes = formData
    .getAll("postes")
    .filter((v): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/.test(v));
  const valeurs = { ...valeursSaisies(formData, ["nom"]), postes: postes.join(",") };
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
  // Sans le bloc à l'écran (pas de Premium, aucun poste), les postes déjà choisis ne changent pas.
  const postesOk =
    formData.get("postesAffiches") !== "oui" ||
    (await enregistrerPostes(supabase, restaurantId, data[0]!.id, postes));
  const lieu = destination && "groupe" in destination ? "au groupe" : "à l'étape";
  if (!articleId && destination) {
    const nouvel = data[0]!.id;
    const { error: erreurLien } =
      "groupe" in destination
        ? await supabase.from("articles_groupes").insert({
            restaurant_id: restaurantId,
            groupe_id: destination.groupe,
            ingredient_id: nouvel,
          })
        : await supabase.rpc("ajouter_articles_etape", {
            etape: destination.etape,
            articles: [nouvel],
            groupe: null,
          });
    if (erreurLien) {
      revalidatePath(chemin, "layout");
      return erreurSimple(
        "ACCES_REFUSE",
        `Article « ${analyse.data.nom} » créé, mais pas ajouté ${lieu}. Cochez-le dans la liste.`,
      );
    }
  }
  revalidatePath(chemin, "layout");
  if (!postesOk) {
    return erreurSimple(
      "SERVICE_INDISPONIBLE",
      `Article « ${analyse.data.nom} » enregistré, mais pas ses postes. Modifiez-le pour réessayer.`,
      valeurs,
    );
  }
  return {
    ok: true,
    message: articleId
      ? "Article enregistré."
      : `Article « ${analyse.data.nom} » créé${destination ? ` et ajouté ${lieu}` : ""}.`,
  };
}

/** Copie un article avec sa photo et ses postes, sous un nom libre. La copie est indépendante. */
export async function dupliquerArticle(
  restaurantId: string,
  articleId: string,
): Promise<ResultatCopie> {
  const chemin = await cheminModifiable(restaurantId);
  if (!chemin) return { etat: erreurSimple("ACCES_REFUSE", REFUS) };
  const supabase = await creerClientServeur();
  const { data: articles } = await supabase
    .from("ingredients")
    .select("id, nom, image_chemin")
    .eq("restaurant_id", restaurantId);
  const source = articles?.find((article) => article.id === articleId);
  if (!articles || !source) {
    return { etat: erreurSimple("INTROUVABLE", "Cet article n'existe plus.") };
  }
  const nom = nomCopie(
    source.nom,
    articles.map((article) => article.nom),
  );
  const { data, error } = await supabase
    .from("ingredients")
    .insert({ restaurant_id: restaurantId, nom, image_chemin: source.image_chemin })
    .select("id")
    .single();
  if (error) {
    return {
      etat: erreurSimple("ACCES_REFUSE", messageBase(error, "Un article porte déjà ce nom.")),
    };
  }
  const { data: postes } = await supabase
    .from("articles_postes")
    .select("poste_id")
    .eq("ingredient_id", articleId)
    .eq("restaurant_id", restaurantId);
  const postesOk = await enregistrerPostes(
    supabase,
    restaurantId,
    data.id,
    (postes ?? []).map((lien) => lien.poste_id as string),
  );
  revalidatePath(chemin, "layout");
  return {
    etat: {
      ok: true,
      message: `Article « ${nom} » créé${postesOk ? "" : ", sans ses postes : cochez-les dans sa fiche"}.`,
    },
    id: data.id,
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

/** Change le nom d'un groupe. */
export async function renommerGroupe(
  restaurantId: string,
  groupeId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["nom"]);
  const analyse = schemaNomSimple.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const chemin = await cheminModifiable(restaurantId);
  if (!chemin) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("groupes_articles")
    .update({ nom: analyse.data.nom })
    .eq("id", groupeId)
    .eq("restaurant_id", restaurantId)
    .select("id");
  if (error || !data?.length) {
    return erreurSimple(
      "ACCES_REFUSE",
      messageBase(error, "Un groupe porte déjà ce nom."),
      valeurs,
    );
  }
  revalidatePath(chemin, "layout");
  return { ok: true, message: `Groupe « ${analyse.data.nom} » enregistré.` };
}

/** Copie un groupe et la liste de ses articles, sous un nom libre. */
export async function dupliquerGroupe(
  restaurantId: string,
  groupeId: string,
): Promise<ResultatCopie> {
  const chemin = await cheminModifiable(restaurantId);
  if (!chemin) return { etat: erreurSimple("ACCES_REFUSE", REFUS) };
  const supabase = await creerClientServeur();
  const { data: groupes } = await supabase
    .from("groupes_articles")
    .select("id, nom, articles_groupes(ingredient_id, cree_le)")
    .eq("restaurant_id", restaurantId);
  const source = groupes?.find((groupe) => groupe.id === groupeId);
  if (!groupes || !source) {
    return { etat: erreurSimple("INTROUVABLE", "Ce groupe n'existe plus.") };
  }
  const nom = nomCopie(
    source.nom,
    groupes.map((groupe) => groupe.nom),
  );
  const { data: copie, error } = await supabase
    .from("groupes_articles")
    .insert({ restaurant_id: restaurantId, nom })
    .select("id")
    .single();
  if (error) {
    return {
      etat: erreurSimple("ACCES_REFUSE", messageBase(error, "Un groupe porte déjà ce nom.")),
    };
  }
  const liens = (source.articles_groupes as { ingredient_id: string; cree_le: string }[])
    .sort((a, b) => a.cree_le.localeCompare(b.cree_le))
    .map(({ ingredient_id }) => ({
      restaurant_id: restaurantId,
      groupe_id: copie.id,
      ingredient_id,
    }));
  if (liens.length > 0) {
    const { error: erreurLiens } = await supabase.from("articles_groupes").insert(liens);
    if (erreurLiens) {
      // Une copie sans ses articles n'aurait pas de sens.
      await supabase.from("groupes_articles").delete().eq("id", copie.id);
      return { etat: erreurSimple("ACCES_REFUSE", "Duplication impossible. Réessayez.") };
    }
  }
  revalidatePath(chemin, "layout");
  return { etat: { ok: true, message: `Groupe « ${nom} » créé.` }, id: copie.id };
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

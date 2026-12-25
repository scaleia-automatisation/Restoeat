"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  schemaChoix,
  schemaEtape,
  schemaLigneEtape,
  schemaNomSimple,
  schemaVariante,
} from "@restoeat/shared";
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
    est_obligatoire: analyse.data.obligatoire || (analyse.data.choixMin ?? 0) >= 1,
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

/** Change le titre, le minimum et le maximum d'une étape. */
export async function modifierEtape(
  restaurantId: string,
  produitId: string,
  etapeId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["titre", "choixMin", "choixMax"]);
  const analyse = schemaEtape.safeParse({
    type: "composition",
    description: "",
    ...donneesFormulaire(formData),
  });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const contexte = await contexteProduit(restaurantId, produitId);
  if (!contexte) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const minimum = analyse.data.choixMin ?? 0;
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("etapes_composition")
    .update({
      titre: analyse.data.titre,
      obligatoire: minimum >= 1,
      choix_min: minimum,
      choix_max: analyse.data.choixMax,
    })
    .eq("id", etapeId)
    .eq("produit_id", produitId)
    .select("id");
  if (error || !data?.length) {
    return erreurSimple(
      "ACCES_REFUSE",
      messageBase(error?.message, "Enregistrement impossible. Réessayez."),
      valeurs,
    );
  }
  revalidatePath(contexte.chemin);
  return { ok: true, message: "Étape enregistrée." };
}

/** Ajoute un produit de la carte comme choix d'un menu : il part vers son propre poste (R5.7). */
export async function ajouterProduitDuMenu(
  restaurantId: string,
  produitId: string,
  etapeId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const analyse = z.uuid().safeParse(formData.get("produitLieId"));
  if (!analyse.success) return erreurSimple("DONNEES_INVALIDES", "Choisissez un produit.");
  const contexte = await contexteProduit(restaurantId, produitId);
  if (!contexte) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const [{ data: produit }, { count }] = await Promise.all([
    supabase
      .from("produits")
      .select("nom")
      .eq("id", analyse.data)
      .eq("restaurant_id", restaurantId)
      .is("archive_le", null)
      .maybeSingle(),
    supabase
      .from("choix_composition")
      .select("id", { count: "exact", head: true })
      .eq("etape_id", etapeId),
  ]);
  if (!produit) return erreurSimple("INTROUVABLE", "Ce produit n'existe plus.");
  // Le nom d'un choix est plus court que celui d'un produit.
  const nom = produit.nom.slice(0, 80).trim();
  const { error } = await supabase.from("choix_composition").insert({
    restaurant_id: restaurantId,
    etape_id: etapeId,
    nom,
    produit_lie_id: analyse.data,
    position: (count ?? 0) + 1,
  });
  if (error) {
    return erreurSimple("ACCES_REFUSE", messageBase(error.message, "Ajout impossible. Réessayez."));
  }
  revalidatePath(contexte.chemin);
  return { ok: true, message: `« ${nom} » ajouté. Réglez son prix sur sa ligne.` };
}

/** Ajoute à une étape des articles choisis un par un, ou tous ceux d'un groupe (R5.10). */
export async function ajouterALEtape(
  restaurantId: string,
  produitId: string,
  etapeId: string,
  source: { articles: string[] } | { groupe: string },
): Promise<EtatFormulaire> {
  const contexte = await contexteProduit(restaurantId, produitId);
  if (!contexte) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const { data: nombre, error } = await supabase.rpc("ajouter_articles_etape", {
    etape: etapeId,
    articles: "articles" in source ? source.articles : null,
    groupe: "groupe" in source ? source.groupe : null,
  });
  if (error) {
    return erreurSimple("ACCES_REFUSE", messageBase(error.message, "Ajout impossible. Réessayez."));
  }
  revalidatePath(`/app/${contexte.restaurant.slug}/catalogue`, "layout");
  if (nombre === 0) return { ok: true, message: "Ces articles étaient déjà dans l'étape." };
  return {
    ok: true,
    message: `${nombre} article${nombre > 1 ? "s ajoutés" : " ajouté"} à l'étape. Réglez les prix sur chaque ligne.`,
  };
}

/** Crée une étape à la fin du produit, puis la remplit ; si le remplissage échoue, elle est retirée. */
async function avecNouvelleEtape(
  restaurantId: string,
  produitId: string,
  etape: { titre: string; choixMin: string },
  remplir: (etapeId: string) => Promise<EtatFormulaire>,
): Promise<EtatFormulaire> {
  const analyse = schemaEtape.safeParse({
    ...etape,
    description: "",
    type: "composition",
    choixMax: "",
  });
  if (!analyse.success) return erreurValidation(analyse.error);
  const contexte = await contexteProduit(restaurantId, produitId);
  if (!contexte) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const minimum = analyse.data.choixMin ?? 0;
  const { data: etapeId, error } = await supabase.rpc("ajouter_etape", {
    produit: produitId,
    type_etape: analyse.data.type,
    titre_etape: analyse.data.titre,
    description_etape: analyse.data.description,
    est_obligatoire: minimum >= 1,
    minimum,
    maximum: null,
  });
  if (error || !etapeId) {
    return erreurSimple(
      "ACCES_REFUSE",
      messageBase(error?.message, "Création de l'étape impossible. Réessayez."),
    );
  }
  const resultat = await remplir(etapeId as string);
  if (!resultat?.ok) {
    // Pas d'étape vide laissée derrière : la personne peut réessayer sans doublon.
    await supabase.from("etapes_composition").delete().eq("id", etapeId);
  }
  return resultat;
}

/** Crée une étape à la fin du produit et y ajoute aussitôt des articles ou un groupe. */
export async function ajouterANouvelleEtape(
  restaurantId: string,
  produitId: string,
  etape: { titre: string; choixMin: string },
  source: { articles: string[] } | { groupe: string },
): Promise<EtatFormulaire> {
  return avecNouvelleEtape(restaurantId, produitId, etape, (etapeId) =>
    ajouterALEtape(restaurantId, produitId, etapeId, source),
  );
}

/** Copie une étape, avec ses articles, ses groupes et leurs réglages, à la fin d'autres produits (R5.13). */
export async function dupliquerEtape(
  restaurantId: string,
  produitId: string,
  etapeId: string,
  produits: string[],
): Promise<EtatFormulaire> {
  const analyse = z.array(z.uuid()).min(1).max(200).safeParse(produits);
  if (!analyse.success) {
    return erreurSimple("DONNEES_INVALIDES", "Choisissez au moins un produit.");
  }
  const contexte = await contexteProduit(restaurantId, produitId);
  if (!contexte) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const [{ data: etape }, { data: cibles }] = await Promise.all([
    supabase
      .from("etapes_composition")
      .select(
        "type, titre, description, obligatoire, choix_min, choix_max, choix_composition(nom, prix_supplement, quantite_max, quantite_incluse, prix_quantite_sup, seuil_supplement, produit_lie_id, ingredient_id, groupe_id, actif, position)",
      )
      .eq("id", etapeId)
      .eq("produit_id", produitId)
      .eq("restaurant_id", restaurantId)
      .maybeSingle(),
    supabase
      .from("produits")
      .select("id, nom")
      .eq("restaurant_id", restaurantId)
      .is("archive_le", null)
      .in("id", [...new Set(analyse.data)]),
  ]);
  if (!etape || !cibles?.length) {
    return erreurSimple("INTROUVABLE", "Cette étape ou ces produits n'existent plus.");
  }

  /** Renvoie ce qui a empêché la copie, ou null. */
  const copier = async (cible: { id: string; nom: string }): Promise<string | null> => {
    const { data: copie, error } = await supabase.rpc("ajouter_etape", {
      produit: cible.id,
      type_etape: etape.type,
      titre_etape: etape.titre,
      description_etape: etape.description,
      est_obligatoire: etape.obligatoire,
      minimum: etape.choix_min,
      maximum: etape.choix_max,
    });
    if (error || !copie) return messageBase(error?.message, "copie impossible");
    // Un produit ne se propose pas lui-même.
    const choix = etape.choix_composition.filter((ligne) => ligne.produit_lie_id !== cible.id);
    if (choix.length === 0) return null;
    const { error: refus } = await supabase
      .from("choix_composition")
      .insert(choix.map((ligne) => ({ ...ligne, restaurant_id: restaurantId, etape_id: copie })));
    if (!refus) return null;
    await supabase.from("etapes_composition").delete().eq("id", copie);
    return messageBase(refus.message, "copie impossible");
  };

  const refus: string[] = [];
  // Par petits lots, pour ne pas surcharger la base.
  for (let debut = 0; debut < cibles.length; debut += 10) {
    const lot = cibles.slice(debut, debut + 10);
    const resultats = await Promise.all(lot.map(copier));
    resultats.forEach((raison, rang) => {
      if (raison) refus.push(`« ${lot[rang]!.nom} » : ${raison}`);
    });
  }
  revalidatePath(`/app/${contexte.restaurant.slug}/catalogue`, "layout");
  const reussies = cibles.length - refus.length;
  const detail = refus.length > 0 ? ` Pas copiée sur ${refus.join(" ; ")}.` : "";
  if (reussies === 0) return erreurSimple("ACCES_REFUSE", detail.trim());
  return {
    ok: true,
    message: `Étape « ${etape.titre} » copiée sur ${reussies} produit${reussies > 1 ? "s" : ""}.${detail}`,
  };
}

/**
 * Copie un groupe d'une étape, avec les réglages de ses articles, vers une autre étape (R5.13).
 * Un article déjà présent dans l'étape d'arrivée n'est pas doublé : il prend les mêmes réglages.
 */
export async function dupliquerGroupeEtape(
  restaurantId: string,
  source: { etapeId: string; groupeId: string },
  produitId: string,
  etape: string | { titre: string; choixMin: string },
): Promise<EtatFormulaire> {
  if (typeof etape !== "string") {
    return avecNouvelleEtape(restaurantId, produitId, etape, (etapeId) =>
      dupliquerGroupeEtape(restaurantId, source, produitId, etapeId),
    );
  }
  const contexte = await contexteProduit(restaurantId, produitId);
  if (!contexte) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const [{ data: lignes }, { data: arrivee }] = await Promise.all([
    supabase
      .from("choix_composition")
      .select(
        "ingredient_id, prix_supplement, quantite_max, quantite_incluse, prix_quantite_sup, seuil_supplement",
      )
      .eq("etape_id", source.etapeId)
      .eq("groupe_id", source.groupeId)
      .eq("restaurant_id", restaurantId)
      .not("ingredient_id", "is", null)
      .order("position"),
    supabase
      .from("etapes_composition")
      .select("id, titre")
      .eq("id", etape)
      .eq("produit_id", produitId)
      .eq("restaurant_id", restaurantId)
      .maybeSingle(),
  ]);
  if (!lignes?.length || !arrivee) {
    return erreurSimple(
      "INTROUVABLE",
      "Ce groupe ou cette étape n'existe plus. Rechargez la page.",
    );
  }
  const { error: refusAjout } = await supabase.rpc("ajouter_articles_etape", {
    etape,
    articles: lignes.map((ligne) => ligne.ingredient_id),
    groupe: source.groupeId,
  });
  const { data: copies } = await supabase
    .from("choix_composition")
    .select("id, ingredient_id")
    .eq("etape_id", etape);
  const reglages = new Map(lignes.map((ligne) => [ligne.ingredient_id, ligne]));
  const { error } = refusAjout
    ? { error: refusAjout }
    : await supabase.rpc("configurer_etape", {
        etape,
        lignes: (copies ?? []).flatMap((copie) => {
          const ligne = reglages.get(copie.ingredient_id);
          if (!ligne) return [];
          return {
            id: copie.id,
            prix: ligne.prix_supplement,
            quantite: ligne.quantite_incluse,
            nombre_sup: ligne.quantite_max - ligne.quantite_incluse,
            // Un choix d'avant les prix par ligne coûte le même prix à chaque unité.
            prix_sup: ligne.prix_quantite_sup ?? ligne.prix_supplement,
            quantite_sup: ligne.seuil_supplement ?? ligne.quantite_incluse + 1,
          };
        }),
      });
  if (error) {
    return erreurSimple("ACCES_REFUSE", messageBase(error.message, "Copie impossible. Réessayez."));
  }
  revalidatePath(`/app/${contexte.restaurant.slug}/catalogue`, "layout");
  return { ok: true, message: `Groupe copié dans « ${arrivee.titre} » avec ses réglages.` };
}

/** Une ligne d'étape telle qu'elle est saisie : tout est du texte. */
export interface SaisieLigne {
  id: string;
  prix: string;
  quantite: string;
  nombreSup: string;
  prixSup: string;
  quantiteSup: string;
}

/** Enregistre toutes les lignes d'une étape ; les erreurs sont rangées par « ligne.champ ». */
export async function configurerEtape(
  restaurantId: string,
  produitId: string,
  etapeId: string,
  lignes: SaisieLigne[],
): Promise<EtatFormulaire> {
  const contexte = await contexteProduit(restaurantId, produitId);
  if (!contexte) return erreurSimple("ACCES_REFUSE", REFUS);
  const analyse = z.array(schemaLigneEtape(contexte.restaurant.devise)).max(200).safeParse(lignes);
  if (!analyse.success) return erreurValidation(analyse.error);
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("configurer_etape", {
    etape: etapeId,
    lignes: analyse.data.map((ligne) => ({
      id: ligne.id,
      prix: ligne.prix,
      quantite: ligne.quantite,
      nombre_sup: ligne.nombreSup,
      prix_sup: ligne.prixSup,
      quantite_sup: ligne.quantiteSup,
    })),
  });
  if (error) {
    return erreurSimple(
      "ACCES_REFUSE",
      messageBase(error.message, "Enregistrement impossible. Rechargez la page et réessayez."),
    );
  }
  revalidatePath(contexte.chemin);
  return { ok: true, message: "Prix et quantités enregistrés." };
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
  revalidatePath(`/app/${contexte.restaurant.slug}/catalogue`, "layout");
  return { ok: true, message: `Variante « ${analyse.data.nom} » ajoutée.` };
}

/** Même ajout depuis l'onglet « Variantes » : le produit se choisit dans une liste. */
export async function ajouterVarianteAuProduit(
  restaurantId: string,
  etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const produitId = String(formData.get("produitId") ?? "");
  const resultat = z.uuid().safeParse(produitId).success
    ? await ajouterVariante(restaurantId, produitId, etat, formData)
    : erreurSimple(
        "DONNEES_INVALIDES",
        "Choisissez un produit.",
        valeursSaisies(formData, ["nom", "prix"]),
      );
  return resultat?.valeurs
    ? { ...resultat, valeurs: { ...resultat.valeurs, produitId } }
    : resultat;
}

/** Nom et prix d'une variante, enregistrés en quittant le champ. */
export async function modifierVariante(
  restaurantId: string,
  produitId: string,
  varianteId: string,
  saisie: { nom: string; prix: string },
): Promise<EtatFormulaire> {
  const contexte = await contexteProduit(restaurantId, produitId);
  if (!contexte) return erreurSimple("ACCES_REFUSE", REFUS);
  const analyse = schemaVariante(contexte.restaurant.devise).safeParse(saisie);
  if (!analyse.success) return erreurValidation(analyse.error);
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("variantes_produits")
    .update({ nom: analyse.data.nom, prix: analyse.data.prix })
    .eq("id", varianteId)
    .eq("produit_id", produitId)
    .eq("restaurant_id", restaurantId)
    .select("id");
  if (error || !data?.length) {
    return erreurSimple("ACCES_REFUSE", "Enregistrement impossible. Rechargez la page.");
  }
  revalidatePath(`/app/${contexte.restaurant.slug}/catalogue`, "layout");
  return { ok: true, message: "Enregistré." };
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
  revalidatePath(`/app/${contexte.restaurant.slug}/catalogue`, "layout");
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
    .is("archive_le", null)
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

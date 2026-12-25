"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  MODES_COMMANDE,
  schemaCorrectionTache,
  schemaEcran,
  schemaParametresEcran,
  schemaPoste,
  schemaRush,
  schemaTempsFacultatif,
} from "@restoeat/shared";
import {
  erreurSimple,
  erreurValidation,
  valeursSaisies,
  type EtatFormulaire,
} from "@/lib/formulaire";
import { creerClientAdmin } from "@/lib/supabase/admin";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { restaurantParId } from "@/modules/restaurants/requetes";

/** Message de la base quand il est destiné à l'utilisateur, sinon un message générique. */
function messageBase(erreur: { code?: string; message: string }, defaut: string) {
  if (erreur.code === "23505") return "Ce nom est déjà utilisé.";
  return erreur.code &&
    ["22023", "42501", "P0002"].includes(erreur.code) &&
    !erreur.message.startsWith("permission denied") &&
    !erreur.message.startsWith("new row violates")
    ? erreur.message
    : defaut;
}

function rafraichir(slug: string) {
  revalidatePath(`/app/${slug}`, "layout");
}

const REFUS = "Vous n'avez pas le droit de gérer le matériel.";

// -----------------------------------------------------------------------------
// Postes de préparation (Premium)
// -----------------------------------------------------------------------------
export async function ajouterPoste(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["nom", "couleur"]);
  const analyse = schemaPoste.safeParse({
    nom: formData.get("nom"),
    couleur: formData.get("couleur"),
  });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase.from("postes_preparation").insert({
    restaurant_id: restaurantId,
    nom: analyse.data.nom,
    couleur: analyse.data.couleur,
    position: 1000,
  });
  if (error) {
    return erreurSimple("SERVICE_INDISPONIBLE", messageBase(error, "Ajout impossible."), valeurs);
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: `Poste « ${analyse.data.nom} » ajouté.` };
}

export async function basculerPoste(
  restaurantId: string,
  posteId: string,
  actif: boolean,
): Promise<void> {
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase
    .from("postes_preparation")
    .update({ actif })
    .eq("id", posteId)
    .eq("restaurant_id", restaurantId);
  rafraichir(restaurant.slug);
}

export async function supprimerPoste(restaurantId: string, posteId: string): Promise<void> {
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase
    .from("postes_preparation")
    .delete()
    .eq("id", posteId)
    .eq("restaurant_id", restaurantId);
  rafraichir(restaurant.slug);
}

/** Postes d'un produit (R5.3) : un produit peut aller vers plusieurs postes. */
export async function enregistrerPostesProduit(
  restaurantId: string,
  produitId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", "Accès refusé.");
  const choisis = formData.getAll("postes").filter((v): v is string => typeof v === "string");
  const supabase = await creerClientServeur();
  const { data: actuels, error: erreurLecture } = await supabase
    .from("produits_postes")
    .select("poste_id")
    .eq("produit_id", produitId)
    .eq("restaurant_id", restaurantId);
  if (erreurLecture) return erreurSimple("SERVICE_INDISPONIBLE", "Réessayez.");
  // Seulement les différences, ajouts d'abord : une commande passée au même moment trouve
  // toujours un poste.
  const dejaLa = new Set(actuels.map((ligne) => ligne.poste_id as string));
  const ajouts = choisis
    .map((posteId, ordre) => ({
      restaurant_id: restaurantId,
      produit_id: produitId,
      poste_id: posteId,
      ordre,
    }))
    .filter((ligne) => !dejaLa.has(ligne.poste_id));
  if (ajouts.length > 0) {
    const { error } = await supabase.from("produits_postes").insert(ajouts);
    if (error) return erreurSimple("SERVICE_INDISPONIBLE", "Réessayez.");
  }
  const retraits = [...dejaLa].filter((posteId) => !choisis.includes(posteId));
  if (retraits.length > 0) {
    const { error } = await supabase
      .from("produits_postes")
      .delete()
      .eq("produit_id", produitId)
      .eq("restaurant_id", restaurantId)
      .in("poste_id", retraits);
    if (error) return erreurSimple("SERVICE_INDISPONIBLE", "Réessayez.");
  }
  rafraichir(restaurant.slug);
  return {
    ok: true,
    message:
      choisis.length === 0
        ? "Aucun poste : le produit s'affiche sur les écrans « toutes commandes »."
        : "Postes enregistrés.",
  };
}

// -----------------------------------------------------------------------------
// Écrans
// -----------------------------------------------------------------------------
function lireEcran(formData: FormData) {
  return schemaEcran.safeParse({
    nom: formData.get("nom"),
    type: formData.get("type"),
    affichage: formData.get("affichage") ?? "par_commande",
    orientation: formData.get("orientation") ?? "auto",
  });
}

export async function ajouterEcran(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["nom", "type"]);
  const analyse = lireEcran(formData);
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("ecrans")
    .insert({ restaurant_id: restaurantId, ...analyse.data })
    .select("id")
    .single();
  if (error || !data) {
    return erreurSimple(
      "SERVICE_INDISPONIBLE",
      error ? messageBase(error, "Ajout impossible.") : "Ajout impossible.",
      valeurs,
    );
  }
  rafraichir(restaurant.slug);
  redirect(`/app/${restaurant.slug}/ecrans/${data.id}`);
}

export async function enregistrerEcran(
  restaurantId: string,
  ecranId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const champs = [
    "nom",
    "type",
    "affichage",
    "orientation",
    "seuilAlerte",
    "seuilRetard",
    "dureePrete",
    "couleur",
  ];
  const valeurs = valeursSaisies(formData, champs);
  const analyse = lireEcran(formData);
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const parametres = schemaParametresEcran.safeParse({
    confirmation: formData.get("confirmation") === "on",
    son: formData.get("son") === "on",
    chronometre: formData.get("chronometre") === "on",
    grandesCartes: formData.get("grandesCartes") === "on",
    seuilAlerte: formData.get("seuilAlerte"),
    seuilRetard: formData.get("seuilRetard"),
    dureePrete: formData.get("dureePrete") ?? undefined,
    couleur: formData.get("couleur") ?? undefined,
  });
  if (!parametres.success) return erreurValidation(parametres.error, valeurs);
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase
    .from("ecrans")
    .update({ ...analyse.data, parametres: parametres.data })
    .eq("id", ecranId)
    .eq("restaurant_id", restaurantId);
  if (error) {
    return erreurSimple(
      "SERVICE_INDISPONIBLE",
      messageBase(error, "Enregistrement impossible."),
      valeurs,
    );
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: "Écran enregistré." };
}

/** Ce que montre un écran de préparation : postes et catégories cochés, ou tout. */
export async function enregistrerAffectations(
  restaurantId: string,
  ecranId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS);
  const postes = formData.getAll("postes").filter((v): v is string => typeof v === "string");
  const categories = formData
    .getAll("categories")
    .filter((v): v is string => typeof v === "string");
  const supabase = await creerClientServeur();
  const { data: actuelles, error: erreurLecture } = await supabase
    .from("affectations_ecrans")
    .select("id, poste_id, categorie_id")
    .eq("ecran_id", ecranId)
    .eq("restaurant_id", restaurantId);
  if (erreurLecture) return erreurSimple("SERVICE_INDISPONIBLE", "Réessayez.");
  // Seulement les différences, ajouts d'abord : l'écran ne repasse jamais par « tout montrer »
  // entre deux clics.
  const lignes = [
    ...postes.map((poste) => ({ poste_id: poste, categorie_id: null })),
    ...categories.map((categorie) => ({ poste_id: null, categorie_id: categorie })),
  ];
  const cible = (ligne: { poste_id: string | null; categorie_id: string | null }) =>
    ligne.poste_id ?? ligne.categorie_id;
  const dejaLa = new Set(actuelles.map(cible));
  const voulues = new Set(lignes.map(cible));
  const ajouts = lignes.filter((ligne) => !dejaLa.has(cible(ligne)));
  if (ajouts.length > 0) {
    const { error } = await supabase
      .from("affectations_ecrans")
      .insert(
        ajouts.map((ligne) => ({ restaurant_id: restaurantId, ecran_id: ecranId, ...ligne })),
      );
    if (error) return erreurSimple("SERVICE_INDISPONIBLE", "Réessayez.");
  }
  const retraits = actuelles.filter((ligne) => !voulues.has(cible(ligne)));
  if (retraits.length > 0) {
    const { error } = await supabase
      .from("affectations_ecrans")
      .delete()
      .eq("ecran_id", ecranId)
      .eq("restaurant_id", restaurantId)
      .in(
        "id",
        retraits.map((ligne) => ligne.id as string),
      );
    if (error) return erreurSimple("SERVICE_INDISPONIBLE", "Réessayez.");
  }
  rafraichir(restaurant.slug);
  return {
    ok: true,
    message:
      lignes.length === 0 ? "L'écran montre tous les produits." : "Affectations enregistrées.",
  };
}

export async function basculerEcran(
  restaurantId: string,
  ecranId: string,
  actif: boolean,
): Promise<void> {
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  const { error } = await supabase
    .from("ecrans")
    .update({ actif })
    .eq("id", ecranId)
    .eq("restaurant_id", restaurantId);
  rafraichir(restaurant.slug);
  if (error) {
    redirect(
      `/app/${restaurant.slug}/ecrans?erreur=${encodeURIComponent(messageBase(error, "Modification impossible."))}`,
    );
  }
}

export async function supprimerEcran(restaurantId: string, ecranId: string): Promise<void> {
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("ecrans")
    .select("appareil_id")
    .eq("id", ecranId)
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (data?.appareil_id) await revoquer(restaurantId, data.appareil_id as string);
  await supabase.from("ecrans").delete().eq("id", ecranId).eq("restaurant_id", restaurantId);
  rafraichir(restaurant.slug);
  redirect(`/app/${restaurant.slug}/ecrans`);
}

// -----------------------------------------------------------------------------
// Appareils
// -----------------------------------------------------------------------------
/** Code d'appairage montré une seule fois, valable 10 minutes. */
export async function genererCodeAppairage(
  restaurantId: string,
  ecranId: string,
): Promise<EtatFormulaire> {
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("creer_code_appairage", { ecran: ecranId });
  if (error || typeof data !== "string") {
    return erreurSimple(
      "SERVICE_INDISPONIBLE",
      error ? messageBase(error, "Code impossible à créer.") : "Code impossible à créer.",
    );
  }
  return { ok: true, message: data };
}

/** Révocation : la base coupe l'accès, puis le compte technique est supprimé. */
async function revoquer(restaurantId: string, appareilId: string): Promise<boolean> {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("revoquer_appareil", { appareil: appareilId });
  if (error) return false;
  if (typeof data === "string") {
    // La permission vient d'être vérifiée par la base : la clé secrète supprime le compte et ses sessions.
    const { error: erreurSuppression } = await creerClientAdmin().auth.admin.deleteUser(data);
    if (erreurSuppression) {
      console.error("Suppression du compte d'appareil impossible", {
        appareil: appareilId,
        restaurant: restaurantId,
      });
    }
  }
  return true;
}

export async function revoquerAppareil(restaurantId: string, appareilId: string): Promise<void> {
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return;
  await revoquer(restaurantId, appareilId);
  rafraichir(restaurant.slug);
}

// -----------------------------------------------------------------------------
// Correction et réaffectation (fiche commande, R11.6, R11.7)
// -----------------------------------------------------------------------------
export async function corrigerTache(
  restaurantId: string,
  tacheId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["quantitePrete", "justification"]);
  const analyse = schemaCorrectionTache.safeParse({
    quantitePrete: formData.get("quantitePrete"),
    justification: formData.get("justification"),
  });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", "Accès refusé.", valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("corriger_tache", {
    tache: tacheId,
    quantite_prete: analyse.data.quantitePrete,
    justification: analyse.data.justification,
  });
  if (error) {
    return erreurSimple(
      "SERVICE_INDISPONIBLE",
      messageBase(error, "Correction impossible."),
      valeurs,
    );
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: "Validation corrigée." };
}

export async function reaffecterTache(
  restaurantId: string,
  tacheId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const poste = formData.get("poste");
  if (typeof poste !== "string" || poste === "") {
    return erreurSimple("DONNEES_INVALIDES", "Choisissez un poste.");
  }
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", "Accès refusé.");
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("reaffecter_tache", { tache: tacheId, poste });
  if (error) {
    return erreurSimple("SERVICE_INDISPONIBLE", messageBase(error, "Réaffectation impossible."));
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: "Produit réaffecté." };
}

// -----------------------------------------------------------------------------
// Temps de préparation (R14.1, R14.2, R14.5) et mode rush (R14.4)
// -----------------------------------------------------------------------------
export async function enregistrerTempsGlobal(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["temps"]);
  const analyse = schemaTempsFacultatif.safeParse(formData.get("temps") ?? "");
  if (!analyse.success || analyse.data === null || analyse.data < 1) {
    return erreurSimple("DONNEES_INVALIDES", "Indiquez un temps entre 1 et 240 minutes.", valeurs);
  }
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", "Accès refusé.", valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase
    .from("parametres_restaurants")
    .update({
      temps_preparation_defaut_minutes: analyse.data,
      afficher_temps_estime_client: formData.get("afficherEstime") === "on",
    })
    .eq("restaurant_id", restaurantId);
  if (error) return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible.", valeurs);
  rafraichir(restaurant.slug);
  return { ok: true, message: "Temps global enregistré." };
}

export async function enregistrerTempsModes(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const modes = MODES_COMMANDE.filter((mode) => formData.has(`temps_${mode}`));
  const valeurs = valeursSaisies(
    formData,
    modes.map((mode) => `temps_${mode}`),
  );
  const temps: { mode: string; valeur: number | null }[] = [];
  for (const mode of modes) {
    const analyse = schemaTempsFacultatif.safeParse(formData.get(`temps_${mode}`));
    if (!analyse.success) {
      return erreurSimple("DONNEES_INVALIDES", "Temps invalide : entre 0 et 240 minutes.", valeurs);
    }
    temps.push({ mode, valeur: analyse.data });
  }
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", "Accès refusé.", valeurs);
  const supabase = await creerClientServeur();
  for (const { mode, valeur } of temps) {
    const { error } = await supabase
      .from("modes_commande")
      .update({ temps_preparation_minutes: valeur })
      .eq("restaurant_id", restaurantId)
      // « À emporter » vaut aussi pour les commandes en ligne à retirer.
      .in("mode", mode === "emporter" ? ["emporter", "click_collect"] : [mode]);
    if (error) return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible.", valeurs);
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: "Temps par mode enregistrés." };
}

export async function enregistrerTempsPoste(
  restaurantId: string,
  posteId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["temps"]);
  const analyse = schemaTempsFacultatif.safeParse(formData.get("temps") ?? "");
  if (!analyse.success) {
    return erreurSimple("DONNEES_INVALIDES", "Temps invalide : entre 0 et 240 minutes.", valeurs);
  }
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", "Accès refusé.", valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase
    .from("postes_preparation")
    .update({ temps_preparation_minutes: analyse.data })
    .eq("id", posteId)
    .eq("restaurant_id", restaurantId);
  if (error) {
    return erreurSimple(
      "SERVICE_INDISPONIBLE",
      messageBase(error, "Enregistrement impossible."),
      valeurs,
    );
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: "Temps du poste enregistré." };
}

/** Applique la moyenne réelle comme temps du produit (R14.2). */
export async function appliquerMoyenne(
  restaurantId: string,
  produitId: string,
  minutes: number,
): Promise<void> {
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant || !Number.isInteger(minutes) || minutes < 0 || minutes > 600) return;
  const supabase = await creerClientServeur();
  await supabase
    .from("produits")
    .update({ temps_preparation_minutes: minutes })
    .eq("id", produitId)
    .eq("restaurant_id", restaurantId);
  rafraichir(restaurant.slug);
}

export async function demarrerRush(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["duree", "type", "valeur"]);
  const analyse = schemaRush.safeParse({
    duree: formData.get("duree"),
    type: formData.get("type"),
    valeur: formData.get("valeur"),
    categories: formData.getAll("categories"),
  });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", "Accès refusé.", valeurs);
  const { duree, type, valeur, categories } = analyse.data;
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("demarrer_rush", {
    restaurant: restaurantId,
    duree_minutes: duree,
    minutes: type === "minutes" ? valeur : null,
    pourcent: type === "pourcent" ? valeur : null,
    categories: categories.length > 0 ? categories : null,
  });
  if (error) {
    return erreurSimple("SERVICE_INDISPONIBLE", messageBase(error, "Rush impossible."), valeurs);
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: "Mode rush lancé." };
}

export async function arreterRush(restaurantId: string): Promise<void> {
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase.rpc("arreter_rush", { restaurant: restaurantId });
  rafraichir(restaurant.slug);
}

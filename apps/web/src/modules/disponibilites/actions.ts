"use server";

import { revalidatePath } from "next/cache";
import {
  schemaFermeture,
  schemaHorairesCategorie,
  schemaPlageHoraire,
  schemaPlageVente,
  schemaRupture,
} from "@restoeat/shared";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";
import { versInstant } from "@/lib/dates";
import {
  erreurSimple,
  erreurValidation,
  valeursSaisies,
  type EtatFormulaire,
} from "@/lib/formulaire";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { mesPermissions, restaurantParId } from "@/modules/restaurants/requetes";

async function restaurantAvec(restaurantId: string, permission: string) {
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) return null;
  const [restaurant, permissions] = await Promise.all([
    restaurantParId(restaurantId),
    mesPermissions(restaurantId),
  ]);
  if (!restaurant || !(permissions as string[]).includes(permission)) return null;
  return restaurant;
}

// -----------------------------------------------------------------------------
// Ruptures
// -----------------------------------------------------------------------------
export async function mettreEnRupture(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["cible", "motif", "duree", "nombreJours", "jusquA"]);
  const analyse = schemaRupture.safeParse({
    nombreJours: "",
    jusquA: "",
    ...Object.fromEntries(formData.entries()),
  });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const restaurant = await restaurantAvec(restaurantId, "catalogue.rupture");
  if (!restaurant) {
    return erreurSimple("ACCES_REFUSE", "Vous n'avez pas le droit de gérer les ruptures.", valeurs);
  }
  const [type, cible] = analyse.data.cible.split(":") as [string, string];
  const jusquA =
    analyse.data.duree === "personnalisee"
      ? versInstant(analyse.data.jusquA, restaurant.fuseauHoraire)
      : null;
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("mettre_en_rupture", {
    restaurant: restaurantId,
    type_cible: type,
    cible,
    motif_rupture: analyse.data.motif,
    duree: analyse.data.duree,
    nombre_jours: analyse.data.duree === "jours" ? Number(analyse.data.nombreJours) : null,
    jusqu_a: jusquA,
  });
  if (error) {
    const message = error.message.includes("formule Premium")
      ? error.message
      : error.message.includes("Durée")
        ? "Cette durée n'est pas valable : choisissez une fin dans le futur (60 jours au plus)."
        : "Mise en rupture impossible. Réessayez.";
    return erreurSimple("ACCES_REFUSE", message, valeurs);
  }
  revalidatePath(`/app/${restaurant.slug}`, "layout");
  return { ok: true, message: "Rupture enregistrée : l'élément ne peut plus être commandé." };
}

export async function leverRupture(restaurantId: string, ruptureId: string): Promise<void> {
  const restaurant = await restaurantAvec(restaurantId, "catalogue.rupture");
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase.rpc("lever_rupture", { rupture: ruptureId });
  revalidatePath(`/app/${restaurant.slug}`, "layout");
}

// -----------------------------------------------------------------------------
// Horaires
// -----------------------------------------------------------------------------
/** « À emporter » : les mêmes horaires en caisse et en ligne (R8.2). */
function modesHoraire(mode: string): string[] {
  return mode === "emporter" || mode === "click_collect" ? ["emporter", "click_collect"] : [mode];
}

export async function ajouterPlageHoraire(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["mode", "ouverture", "fermeture"]);
  const analyse = schemaPlageHoraire.safeParse({
    mode: formData.get("mode"),
    jours: formData.getAll("jours"),
    ouverture: formData.get("ouverture"),
    fermeture: formData.get("fermeture"),
  });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const restaurant = await restaurantAvec(restaurantId, "horaires.modifier");
  if (!restaurant)
    return erreurSimple(
      "ACCES_REFUSE",
      "Vous n'avez pas le droit de modifier les horaires.",
      valeurs,
    );
  const supabase = await creerClientServeur();
  const { error } = await supabase.from("horaires_restaurants").insert(
    modesHoraire(analyse.data.mode).flatMap((mode) =>
      analyse.data.jours.map((jour) => ({
        restaurant_id: restaurantId,
        mode,
        jour_semaine: jour,
        heure_ouverture: analyse.data.ouverture,
        heure_fermeture: analyse.data.fermeture,
      })),
    ),
  );
  if (error)
    return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Réessayez.", valeurs);
  revalidatePath(`/app/${restaurant.slug}/horaires`);
  return { ok: true, message: "Horaires ajoutés." };
}

export async function supprimerPlageHoraire(restaurantId: string, plageId: string): Promise<void> {
  const restaurant = await restaurantAvec(restaurantId, "horaires.modifier");
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  const { data: plage } = await supabase
    .from("horaires_restaurants")
    .select("mode, jour_semaine, heure_ouverture, heure_fermeture")
    .eq("id", plageId)
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (!plage) return;
  await supabase
    .from("horaires_restaurants")
    .delete()
    .eq("restaurant_id", restaurantId)
    .in("mode", modesHoraire(plage.mode))
    .eq("jour_semaine", plage.jour_semaine)
    .eq("heure_ouverture", plage.heure_ouverture)
    .eq("heure_fermeture", plage.heure_fermeture);
  revalidatePath(`/app/${restaurant.slug}/horaires`);
}

export async function ajouterFermeture(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["type", "debut", "fin", "motif"]);
  const analyse = schemaFermeture.safeParse(Object.fromEntries(formData.entries()));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const restaurant = await restaurantAvec(restaurantId, "horaires.modifier");
  if (!restaurant)
    return erreurSimple(
      "ACCES_REFUSE",
      "Vous n'avez pas le droit de modifier les horaires.",
      valeurs,
    );
  // Du début du premier jour à la fin du dernier jour, dans le fuseau du restaurant.
  const debut = versInstant(analyse.data.debut, restaurant.fuseauHoraire);
  const lendemain = new Date(`${analyse.data.fin}T00:00:00Z`);
  lendemain.setUTCDate(lendemain.getUTCDate() + 1);
  const fin = versInstant(lendemain.toISOString().slice(0, 10), restaurant.fuseauHoraire);
  if (!debut || !fin) return erreurSimple("DONNEES_INVALIDES", "Dates invalides.", valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase.from("fermetures_exceptionnelles").insert({
    restaurant_id: restaurantId,
    type: analyse.data.type,
    debut,
    fin,
    motif: analyse.data.motif || null,
  });
  if (error)
    return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Réessayez.", valeurs);
  revalidatePath(`/app/${restaurant.slug}/horaires`);
  return { ok: true, message: "Fermeture enregistrée." };
}

export async function supprimerFermeture(restaurantId: string, fermetureId: string): Promise<void> {
  const restaurant = await restaurantAvec(restaurantId, "horaires.modifier");
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase
    .from("fermetures_exceptionnelles")
    .delete()
    .eq("id", fermetureId)
    .eq("restaurant_id", restaurantId);
  revalidatePath(`/app/${restaurant.slug}/horaires`);
}

/** Ferme tout de suite les commandes en ligne (1 heure, 3 heures) ou les rouvre (« rouvrir »). */
export async function fermerCommandesEnLigne(
  restaurantId: string,
  duree: "1h" | "3h" | "rouvrir",
): Promise<void> {
  const restaurant = await restaurantAvec(restaurantId, "horaires.modifier");
  if (!restaurant) return;
  const heures = duree === "1h" ? 1 : duree === "3h" ? 3 : 0;
  const supabase = await creerClientServeur();
  await supabase.rpc("fermer_commandes_en_ligne", {
    restaurant: restaurantId,
    jusqu_a: heures ? new Date(Date.now() + heures * 3_600_000).toISOString() : null,
  });
  revalidatePath(`/app/${restaurant.slug}/horaires`);
}

// -----------------------------------------------------------------------------
// Plages de vente d'un produit (R6.7)
// -----------------------------------------------------------------------------
export async function ajouterPlageVente(
  restaurantId: string,
  produitId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["debut", "fin"]);
  const analyse = schemaPlageVente.safeParse({
    jours: formData.getAll("jours"),
    debut: formData.get("debut"),
    fin: formData.get("fin"),
  });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const restaurant = await restaurantAvec(restaurantId, "catalogue.modifier");
  if (!restaurant)
    return erreurSimple(
      "ACCES_REFUSE",
      "Vous n'avez pas le droit de modifier le catalogue.",
      valeurs,
    );
  const supabase = await creerClientServeur();
  const { error } = await supabase.from("disponibilites_produits").insert({
    restaurant_id: restaurantId,
    produit_id: produitId,
    jours_semaine: analyse.data.jours,
    heure_debut: analyse.data.debut,
    heure_fin: analyse.data.fin,
  });
  if (error)
    return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Réessayez.", valeurs);
  revalidatePath(`/app/${restaurant.slug}/catalogue/produits/${produitId}`);
  return { ok: true, message: "Plage de vente ajoutée." };
}

export async function modifierPlageVente(
  restaurantId: string,
  produitId: string,
  plageId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const analyse = schemaPlageVente.safeParse({
    jours: formData.getAll("jours"),
    debut: formData.get("debut"),
    fin: formData.get("fin"),
  });
  if (!analyse.success) return erreurValidation(analyse.error);
  const restaurant = await restaurantAvec(restaurantId, "catalogue.modifier");
  if (!restaurant)
    return erreurSimple("ACCES_REFUSE", "Vous n'avez pas le droit de modifier le catalogue.");
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("disponibilites_produits")
    .update({
      jours_semaine: analyse.data.jours,
      heure_debut: analyse.data.debut,
      heure_fin: analyse.data.fin,
    })
    .eq("id", plageId)
    .eq("produit_id", produitId)
    .eq("restaurant_id", restaurantId)
    .select("id");
  if (error || !data?.length) return erreurSimple("SERVICE_INDISPONIBLE", "Réessayez.");
  revalidatePath(`/app/${restaurant.slug}/catalogue/produits/${produitId}`);
  return { ok: true, message: "Plage de vente enregistrée." };
}

export async function supprimerPlageVente(
  restaurantId: string,
  produitId: string,
  plageId: string,
): Promise<void> {
  const restaurant = await restaurantAvec(restaurantId, "catalogue.modifier");
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase
    .from("disponibilites_produits")
    .delete()
    .eq("id", plageId)
    .eq("produit_id", produitId);
  revalidatePath(`/app/${restaurant.slug}/catalogue/produits/${produitId}`);
}

// -----------------------------------------------------------------------------
// Horaires d'ouverture d'une catégorie (R6.7)
// -----------------------------------------------------------------------------
export async function enregistrerHorairesCategorie(
  restaurantId: string,
  categorieId: string,
  creneaux: { jours: number[]; debut: string; fin: string }[],
): Promise<EtatFormulaire> {
  const analyse = schemaHorairesCategorie.safeParse(creneaux);
  if (!analyse.success) return erreurValidation(analyse.error);
  const restaurant = await restaurantAvec(restaurantId, "catalogue.modifier");
  if (!restaurant) {
    return erreurSimple("ACCES_REFUSE", "Vous n'avez pas le droit de modifier le catalogue.");
  }
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("definir_horaires_categorie", {
    categorie: categorieId,
    // En base, minuit en fin de journée s'écrit 24:00.
    plages: analyse.data.map((creneau) => ({
      ...creneau,
      fin: creneau.fin === "00:00" ? "24:00" : creneau.fin,
    })),
  });
  if (error) {
    return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Réessayez.");
  }
  revalidatePath(`/app/${restaurant.slug}`, "layout");
  return { ok: true, message: "Horaires enregistrés." };
}

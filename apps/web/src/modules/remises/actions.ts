"use server";

import { revalidatePath } from "next/cache";
import {
  choixRemisePourBase,
  schemaChoixRemise,
  schemaMotifRemise,
  schemaProfilRemise,
  type ChoixRemise,
} from "@restoeat/shared";
import {
  erreurChamps,
  erreurSimple,
  erreurValidation,
  valeursSaisies,
  type EtatFormulaire,
} from "@/lib/formulaire";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { mesPermissions, restaurantParId } from "@/modules/restaurants/requetes";
import { reglagesRemise, type ReglagesRemise } from "./requetes";

const REFUS = "Vous n'avez pas le droit de modifier les remises.";

export type ResultatRemise = { ok: true } | { ok: false; message: string };

export interface EmployeRemise {
  id: string;
  nom: string;
  /** A déjà eu son repas employé aujourd'hui. */
  repasPris: boolean;
}

async function restaurantModifiable(restaurantId: string) {
  const [restaurant, permissions] = await Promise.all([
    restaurantParId(restaurantId),
    mesPermissions(restaurantId),
  ]);
  return restaurant && permissions.includes("parametres.modifier") ? restaurant : null;
}

// -----------------------------------------------------------------------------
// Caisse et comptoir
// -----------------------------------------------------------------------------
export async function lireReglagesRemise(restaurantId: string): Promise<ReglagesRemise | null> {
  return reglagesRemise(restaurantId);
}

export async function employesRemise(restaurantId: string): Promise<EmployeRemise[]> {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("employes_remise", { restaurant: restaurantId });
  if (error) throw new Error("Équipe indisponible");
  return ((data ?? []) as { id: string; nom: string; repas_pris: boolean }[]).map((employe) => ({
    id: employe.id,
    nom: employe.nom,
    repasPris: employe.repas_pris,
  }));
}

/** Accorde une remise à une commande déjà enregistrée, ou la retire (`null`). La base vérifie tout. */
export async function accorderRemise(
  restaurantId: string,
  commandeId: string,
  choix: ChoixRemise | null,
): Promise<ResultatRemise> {
  const analyse = schemaChoixRemise.nullable().safeParse(choix);
  if (!analyse.success) return { ok: false, message: "Remise invalide." };
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return { ok: false, message: "Session expirée. Reconnectez-vous." };
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("accorder_remise", {
    commande: commandeId,
    choix: analyse.data ? choixRemisePourBase(analyse.data) : null,
  });
  if (error) {
    return {
      ok: false,
      message: ["22023", "42501"].includes(error.code)
        ? `${error.message}.`
        : "Remise non enregistrée. Vérifiez la connexion puis réessayez.",
    };
  }
  revalidatePath(`/app/${restaurant.slug}`, "layout");
  return { ok: true };
}

// -----------------------------------------------------------------------------
// Paramètres
// -----------------------------------------------------------------------------
/** Enregistre un profil dès qu'un réglage change. */
export async function enregistrerProfilRemise(
  restaurantId: string,
  profilId: string,
  saisie: { nom: string; type: string; valeur: string; actif: boolean },
): Promise<ResultatRemise> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return { ok: false, message: REFUS };
  const analyse = schemaProfilRemise(restaurant.devise).safeParse(saisie);
  if (!analyse.success) {
    return { ok: false, message: analyse.error.issues[0]?.message ?? "Réglage invalide." };
  }
  const supabase = await creerClientServeur();
  const { error } = await supabase
    .from("profils_remise")
    .update({ ...analyse.data, actif: saisie.actif === true })
    .eq("id", profilId)
    .eq("restaurant_id", restaurantId);
  if (error) {
    return {
      ok: false,
      message:
        error.code === "23505" ? "Ce profil existe déjà." : "Profil non enregistré. Réessayez.",
    };
  }
  revalidatePath(`/app/${restaurant.slug}`, "layout");
  return { ok: true };
}

export async function ajouterProfilRemise(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["nom"]);
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const analyse = schemaProfilRemise(restaurant.devise).safeParse({
    nom: formData.get("nom") ?? "",
    type: "pourcentage",
    valeur: "",
  });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase
    .from("profils_remise")
    .insert({ restaurant_id: restaurantId, ...analyse.data });
  if (error) {
    return error.code === "23505"
      ? erreurChamps({ nom: "Ce profil existe déjà." }, valeurs)
      : erreurSimple("DONNEES_INVALIDES", "Profil non ajouté. Réessayez.", valeurs);
  }
  revalidatePath(`/app/${restaurant.slug}`, "layout");
  return { ok: true, message: `Profil « ${analyse.data.nom} » ajouté : réglez sa remise.` };
}

/** Les commandes passées gardent leur remise ; les clients de ce profil n'en ont plus. */
export async function supprimerProfilRemise(restaurantId: string, profilId: string): Promise<void> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase
    .from("profils_remise")
    .delete()
    .eq("id", profilId)
    .eq("restaurant_id", restaurantId);
  revalidatePath(`/app/${restaurant.slug}`, "layout");
}

export async function ajouterMotifRemise(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["libelle"]);
  const analyse = schemaMotifRemise.safeParse({ libelle: formData.get("libelle") ?? "" });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase
    .from("motifs_remise")
    .insert({ restaurant_id: restaurantId, libelle: analyse.data.libelle });
  if (error) {
    return error.code === "23505"
      ? erreurChamps({ libelle: "Ce motif existe déjà." }, valeurs)
      : erreurSimple("DONNEES_INVALIDES", "Motif non ajouté. Réessayez.", valeurs);
  }
  revalidatePath(`/app/${restaurant.slug}`, "layout");
  return { ok: true, message: `Motif « ${analyse.data.libelle} » ajouté.` };
}

export async function supprimerMotifRemise(restaurantId: string, motifId: string): Promise<void> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase.from("motifs_remise").delete().eq("id", motifId).eq("restaurant_id", restaurantId);
  revalidatePath(`/app/${restaurant.slug}`, "layout");
}

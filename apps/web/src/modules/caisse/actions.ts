"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  schemaEncaissement,
  schemaModificationEncaissement,
  schemaMotif,
  schemaRemboursement,
  schemaRemise,
} from "@restoeat/shared";
import {
  erreurSimple,
  erreurValidation,
  valeursSaisies,
  type EtatFormulaire,
} from "@/lib/formulaire";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { restaurantParId } from "@/modules/restaurants/requetes";

function messageBase(erreur: { code?: string; message: string }, defaut: string) {
  return erreur.code && ["22023", "42501", "P0002"].includes(erreur.code) ? erreur.message : defaut;
}

async function restaurantOuNull(restaurantId: string) {
  return restaurantParId(restaurantId);
}

function rafraichir(slug: string) {
  revalidatePath(`/app/${slug}`, "layout");
}

/** Encaissement déclaré ; la clé (générée à l'affichage) protège du double envoi. */
export async function encaisser(
  restaurantId: string,
  commandeId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["moyen", "montant", "payeur", "reference"]);
  const restaurant = await restaurantOuNull(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", "Session expirée.", valeurs);
  const analyse = schemaEncaissement(restaurant.devise).safeParse({
    moyen: formData.get("moyen") ?? "",
    montant: formData.get("montant") ?? "",
    payeur: formData.get("payeur") ?? "",
    reference: formData.get("reference") ?? "",
  });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const cle = String(formData.get("cle") ?? "");
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("enregistrer_encaissement", {
    commande: commandeId,
    moyen: analyse.data.moyen,
    montant: analyse.data.montant,
    cle,
    payeur: analyse.data.payeur || null,
    reference: analyse.data.reference || null,
  });
  if (error) {
    return erreurSimple(
      "DONNEES_INVALIDES",
      messageBase(error, "Encaissement non enregistré. Vérifiez la connexion puis réessayez."),
      valeurs,
    );
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: "Encaissement enregistré." };
}

/** Change le moyen ou le montant : l'ancien est contre-passé et le bon enregistré, d'un bloc. */
export async function modifierEncaissement(
  restaurantId: string,
  encaissementId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["moyen", "montant", "motif"]);
  const restaurant = await restaurantOuNull(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", "Session expirée.", valeurs);
  const analyse = schemaModificationEncaissement(restaurant.devise).safeParse({
    moyen: formData.get("moyen") ?? "",
    montant: formData.get("montant") ?? "",
    motif: formData.get("motif") ?? "",
  });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("modifier_encaissement", {
    encaissement: encaissementId,
    moyen: analyse.data.moyen,
    montant: analyse.data.montant,
    motif: analyse.data.motif,
    cle: String(formData.get("cle") ?? ""),
  });
  if (error) {
    return erreurSimple(
      "DONNEES_INVALIDES",
      messageBase(error, "Modification non enregistrée : l'encaissement n'a pas changé."),
      valeurs,
    );
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: "Encaissement modifié." };
}

/** « Supprimer » : contre-passation, le reste à payer revient. */
export async function annulerEncaissement(
  restaurantId: string,
  encaissementId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["motif"]);
  const analyse = schemaMotif.safeParse({ motif: formData.get("motif") ?? "" });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const restaurant = await restaurantOuNull(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", "Session expirée.", valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("annuler_encaissement", {
    encaissement: encaissementId,
    motif: analyse.data.motif,
  });
  if (error) {
    return erreurSimple("ACCES_REFUSE", messageBase(error, "Suppression impossible."), valeurs);
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: "Encaissement supprimé." };
}

export async function rembourser(
  restaurantId: string,
  commandeId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["moyen", "montant", "motif"]);
  const restaurant = await restaurantOuNull(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", "Session expirée.", valeurs);
  const analyse = schemaRemboursement(restaurant.devise).safeParse({
    moyen: formData.get("moyen") ?? "",
    montant: formData.get("montant") ?? "",
    motif: formData.get("motif") ?? "",
  });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("rembourser_commande", {
    commande: commandeId,
    moyen: analyse.data.moyen,
    montant: analyse.data.montant,
    motif: analyse.data.motif,
  });
  if (error) {
    return erreurSimple("ACCES_REFUSE", messageBase(error, "Remboursement impossible."), valeurs);
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: "Remboursement enregistré." };
}

export async function appliquerRemise(
  restaurantId: string,
  commandeId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["valeur", "motif"]);
  const restaurant = await restaurantOuNull(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", "Session expirée.", valeurs);
  const analyse = schemaRemise(restaurant.devise).safeParse({
    valeur: formData.get("valeur") ?? "",
    motif: formData.get("motif") ?? "",
  });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("appliquer_remise", {
    commande: commandeId,
    type_remise: analyse.data.type,
    valeur: analyse.data.valeur,
    motif: analyse.data.motif,
  });
  if (error) {
    return erreurSimple("ACCES_REFUSE", messageBase(error, "Remise impossible."), valeurs);
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: "Remise appliquée." };
}

/** Émet le ticket (ou un duplicata) puis ouvre la page d'impression. */
export async function imprimerTicket(restaurantId: string, commandeId: string): Promise<void> {
  const restaurant = await restaurantOuNull(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("emettre_ticket", { commande: commandeId });
  if (error || !data) return;
  rafraichir(restaurant.slug);
  redirect(`/app/${restaurant.slug}/commandes/${commandeId}/ticket/${data as string}`);
}

/** Regroupe les commandes cochées puis ouvre l'écran de paiement groupé (Premium). */
export async function regrouperCommandes(restaurantId: string, formData: FormData): Promise<void> {
  const restaurant = await restaurantOuNull(restaurantId);
  if (!restaurant) return;
  const commandes = formData
    .getAll("commandes")
    .map(String)
    .filter((valeur) => /^[0-9a-f-]{36}$/.test(valeur));
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("creer_regroupement", {
    restaurant: restaurantId,
    commandes,
  });
  if (error || !data) {
    redirect(
      `/app/${restaurant.slug}/caisse?erreur=${encodeURIComponent(messageBase(error ?? { message: "" }, "Regroupement impossible."))}`,
    );
  }
  redirect(`/app/${restaurant.slug}/caisse/regroupements/${data as string}`);
}

export async function encaisserRegroupement(
  restaurantId: string,
  regroupementId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["moyen", "montant", "payeur", "reference"]);
  const restaurant = await restaurantOuNull(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", "Session expirée.", valeurs);
  const analyse = schemaEncaissement(restaurant.devise).safeParse({
    moyen: formData.get("moyen") ?? "",
    montant: formData.get("montant") ?? "",
    payeur: formData.get("payeur") ?? "",
    reference: formData.get("reference") ?? "",
  });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("encaisser_regroupement", {
    regroupement: regroupementId,
    moyen: analyse.data.moyen,
    montant: analyse.data.montant,
    cle: String(formData.get("cle") ?? ""),
    payeur: analyse.data.payeur || null,
    reference: analyse.data.reference || null,
  });
  if (error) {
    return erreurSimple(
      "DONNEES_INVALIDES",
      messageBase(error, "Encaissement non enregistré. Vérifiez la connexion puis réessayez."),
      valeurs,
    );
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: "Paiement groupé enregistré et réparti." };
}

export async function cloturerJournee(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["jour"]);
  const jour = String(formData.get("jour") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(jour)) {
    return erreurValidation(
      { issues: [{ path: ["jour"], message: "Choisissez une journée." }] } as never,
      valeurs,
    );
  }
  const restaurant = await restaurantOuNull(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", "Session expirée.", valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("cloturer_journee", { restaurant: restaurantId, jour });
  if (error) {
    return erreurSimple("ACCES_REFUSE", messageBase(error, "Clôture impossible."), valeurs);
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: "Journée clôturée. Les totaux sont figés." };
}

"use server";

import { revalidatePath } from "next/cache";
import { schemaImprimante, schemaRegleImpression } from "@restoeat/shared";
import {
  erreurSimple,
  erreurValidation,
  valeursSaisies,
  type EtatFormulaire,
} from "@/lib/formulaire";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { revoquerAppareil } from "@/modules/preparation/actions";
import { restaurantParId } from "@/modules/restaurants/requetes";

/** Message de la base quand il est destiné à l'utilisateur, sinon un message générique. */
function messageBase(erreur: { code?: string; message: string }, defaut: string) {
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
const CHAMPS_IMPRIMANTE = [
  "nom",
  "usage",
  "connexion",
  "adresseIp",
  "port",
  "nomSysteme",
  "largeurMm",
  "langage",
  "etiquetteLargeurMm",
  "etiquetteHauteurMm",
] as const;

function lireImprimante(formData: FormData) {
  return schemaImprimante.safeParse({
    nom: formData.get("nom"),
    usage: formData.get("usage") ?? undefined,
    connexion: formData.get("connexion") ?? undefined,
    adresseIp: formData.get("adresseIp") ?? undefined,
    port: formData.get("port") || undefined,
    nomSysteme: formData.get("nomSysteme") ?? undefined,
    largeurMm: formData.get("largeurMm") || undefined,
    langage: formData.get("langage") || undefined,
    etiquetteLargeurMm: formData.get("etiquetteLargeurMm") || undefined,
    etiquetteHauteurMm: formData.get("etiquetteHauteurMm") || undefined,
    impressionAuto: formData.get("impressionAuto") === "on",
  });
}

function colonnesImprimante(donnees: ReturnType<typeof schemaImprimante.parse>) {
  const usb = donnees.connexion === "usb";
  return {
    nom: donnees.nom,
    usage: donnees.usage,
    connexion: donnees.connexion,
    adresse_ip: usb ? null : donnees.adresseIp,
    port: donnees.port,
    nom_systeme: usb ? donnees.nomSysteme : null,
    largeur_mm: donnees.largeurMm,
    langage: donnees.langage,
    etiquette_largeur_mm: donnees.etiquetteLargeurMm,
    etiquette_hauteur_mm: donnees.etiquetteHauteurMm,
    impression_auto: donnees.impressionAuto,
  };
}

export async function ajouterImprimante(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, CHAMPS_IMPRIMANTE, ["impressionAuto"]);
  const analyse = lireImprimante(formData);
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase
    .from("imprimantes")
    .insert({ restaurant_id: restaurantId, ...colonnesImprimante(analyse.data) });
  if (error) {
    return erreurSimple("SERVICE_INDISPONIBLE", messageBase(error, "Ajout impossible."), valeurs);
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: `Imprimante « ${analyse.data.nom} » ajoutée.` };
}

export async function enregistrerImprimante(
  restaurantId: string,
  imprimanteId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, CHAMPS_IMPRIMANTE, ["impressionAuto"]);
  const analyse = lireImprimante(formData);
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase
    .from("imprimantes")
    .update(colonnesImprimante(analyse.data))
    .eq("id", imprimanteId)
    .eq("restaurant_id", restaurantId);
  if (error) {
    return erreurSimple(
      "SERVICE_INDISPONIBLE",
      messageBase(error, "Enregistrement impossible."),
      valeurs,
    );
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: "Imprimante enregistrée." };
}

export async function basculerImprimante(
  restaurantId: string,
  imprimanteId: string,
  actif: boolean,
): Promise<void> {
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase
    .from("imprimantes")
    .update({ actif })
    .eq("id", imprimanteId)
    .eq("restaurant_id", restaurantId);
  rafraichir(restaurant.slug);
}

export async function supprimerImprimante(
  restaurantId: string,
  imprimanteId: string,
): Promise<void> {
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase
    .from("imprimantes")
    .delete()
    .eq("id", imprimanteId)
    .eq("restaurant_id", restaurantId);
  rafraichir(restaurant.slug);
}

// -----------------------------------------------------------------------------
// Règles d'impression automatique
// -----------------------------------------------------------------------------
export async function ajouterRegle(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, [
    "imprimanteId",
    "document",
    "declencheur",
    "destination",
    "copies",
  ]);
  const analyse = schemaRegleImpression.safeParse({
    imprimanteId: formData.get("imprimanteId"),
    document: formData.get("document"),
    declencheur: formData.get("declencheur") ?? undefined,
    destination: formData.get("destination") ?? "",
    copies: formData.get("copies") || undefined,
  });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase.from("regles_impression").insert({
    restaurant_id: restaurantId,
    imprimante_id: analyse.data.imprimanteId,
    document: analyse.data.document,
    declencheur: analyse.data.declencheur,
    poste_id: analyse.data.posteId,
    categorie_id: analyse.data.categorieId,
    copies: analyse.data.copies,
  });
  if (error) {
    return erreurSimple("SERVICE_INDISPONIBLE", messageBase(error, "Ajout impossible."), valeurs);
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: "Règle ajoutée." };
}

export async function supprimerRegle(restaurantId: string, regleId: string): Promise<void> {
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase
    .from("regles_impression")
    .delete()
    .eq("id", regleId)
    .eq("restaurant_id", restaurantId);
  rafraichir(restaurant.slug);
}

// -----------------------------------------------------------------------------
// Impressions à la demande
// -----------------------------------------------------------------------------
async function appel(
  restaurantId: string,
  fonction: string,
  parametres: Record<string, unknown>,
  succes: string,
): Promise<EtatFormulaire> {
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc(fonction, parametres);
  if (error) {
    return erreurSimple("SERVICE_INDISPONIBLE", messageBase(error, "Impression impossible."));
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: succes };
}

export async function imprimerTest(
  restaurantId: string,
  imprimanteId: string,
): Promise<EtatFormulaire> {
  return appel(
    restaurantId,
    "imprimer_test",
    { imprimante: imprimanteId },
    "Impression de test envoyée.",
  );
}

/** Bon client, ticket de préparation ou étiquettes, choisis dans la fiche commande. */
export async function imprimerDocument(
  restaurantId: string,
  commandeId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const imprimante = formData.get("imprimanteId");
  const document = formData.get("document");
  if (
    typeof imprimante !== "string" ||
    typeof document !== "string" ||
    !["ticket_client", "ticket_preparation", "etiquette"].includes(document)
  ) {
    return erreurSimple("DONNEES_INVALIDES", "Choisissez l'imprimante et le document.");
  }
  if (document === "etiquette") {
    return appel(
      restaurantId,
      "imprimer_etiquettes",
      { commande: commandeId, imprimante },
      "Étiquettes envoyées à l'imprimante.",
    );
  }
  return appel(
    restaurantId,
    "imprimer_document",
    { commande: commandeId, imprimante, document },
    "Envoyé à l'imprimante.",
  );
}

export async function imprimerTicketCaisse(
  restaurantId: string,
  ticketId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const imprimante = formData.get("imprimanteId");
  if (typeof imprimante !== "string" || imprimante === "") {
    return erreurSimple("DONNEES_INVALIDES", "Choisissez l'imprimante.");
  }
  return appel(
    restaurantId,
    "imprimer_ticket_caisse",
    { ticket: ticketId, imprimante },
    "Ticket envoyé à l'imprimante.",
  );
}

/** La réimpression est un nouveau travail : elle est rangée à la date d'aujourd'hui. */
export async function reimprimerTravail(
  restaurantId: string,
  travailId: string,
  jourPasse: boolean,
): Promise<EtatFormulaire> {
  return appel(
    restaurantId,
    "reimprimer_travail",
    { travail: travailId },
    jourPasse
      ? "Réimpression envoyée. Elle est aussi rangée dans « Aujourd'hui »."
      : "Réimpression envoyée.",
  );
}

export async function resoudreTravail(
  restaurantId: string,
  travailId: string,
  imprime: boolean,
): Promise<void> {
  await appel(restaurantId, "resoudre_travail", { travail: travailId, imprime }, "");
}

// -----------------------------------------------------------------------------
// Print Bridge
// -----------------------------------------------------------------------------
export async function genererCodePont(restaurantId: string): Promise<EtatFormulaire> {
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("creer_code_appairage_pont", {
    restaurant: restaurantId,
  });
  if (error || typeof data !== "string") {
    return erreurSimple(
      "SERVICE_INDISPONIBLE",
      error ? messageBase(error, "Code impossible à créer.") : "Code impossible à créer.",
    );
  }
  return { ok: true, message: data };
}

export async function revoquerPont(restaurantId: string, pontId: string): Promise<void> {
  await revoquerAppareil(restaurantId, pontId);
}

// -----------------------------------------------------------------------------
// Sortie des commandes : impression, affichage ou les deux (R15.3)
// -----------------------------------------------------------------------------
const SORTIES = ["impression", "affichage", "impression_et_affichage"] as const;

export async function enregistrerSortieCommandes(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const sortie = formData.get("sortie");
  if (typeof sortie !== "string" || !(SORTIES as readonly string[]).includes(sortie)) {
    return erreurSimple("DONNEES_INVALIDES", "Choisissez une sortie.");
  }
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("parametres_restaurants")
    .update({ mode_sortie_commandes: sortie })
    .eq("restaurant_id", restaurantId)
    .select("restaurant_id");
  if (error || !data || data.length === 0) {
    return erreurSimple("ACCES_REFUSE", "Vous n'avez pas le droit de modifier les paramètres.");
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: "Réglage enregistré." };
}

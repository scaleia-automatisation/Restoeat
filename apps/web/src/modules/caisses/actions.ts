"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { analyserMontant } from "@restoeat/shared";
import { erreurSimple, valeursSaisies, type EtatFormulaire } from "@/lib/formulaire";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { restaurantParId } from "@/modules/restaurants/requetes";
import { adresseEatresto, envoyerEmail } from "@/lib/email";
import { texteDuJour } from "./rapport";
import { responsablesRestaurant } from "./requetes";

function messageBase(erreur: { code?: string; message: string }, defaut: string) {
  return erreur.code &&
    ["22023", "42501", "P0001", "P0002"].includes(erreur.code) &&
    !erreur.message.startsWith("permission denied") &&
    !erreur.message.startsWith("new row violates")
    ? erreur.message
    : defaut;
}

function rafraichir(slug: string) {
  revalidatePath(`/app/${slug}`, "layout");
}

const CODE = /^\d{4,6}$/;
const REFUS = "Vous n'avez pas le droit de gérer les caisses.";

// -----------------------------------------------------------------------------
// Caisses nommées
// -----------------------------------------------------------------------------
export async function ajouterCaisse(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["nom", "fond"]);
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const nom = String(formData.get("nom") ?? "").trim();
  if (nom.length < 1 || nom.length > 40) {
    return erreurSimple(
      "DONNEES_INVALIDES",
      "Donnez un nom à la caisse (40 caractères au plus).",
      valeurs,
    );
  }
  const fond = analyserMontant(String(formData.get("fond") || "0"), restaurant.devise);
  if (fond === null || fond < 0) {
    return erreurSimple("DONNEES_INVALIDES", "Fond de caisse invalide.", valeurs);
  }
  const supabase = await creerClientServeur();
  const { error } = await supabase
    .from("caisses")
    .insert({ restaurant_id: restaurantId, nom, fond_defaut: fond });
  if (error) {
    return erreurSimple(
      "SERVICE_INDISPONIBLE",
      error.code === "23505"
        ? "Ce nom de caisse existe déjà."
        : messageBase(error, "Ajout impossible."),
      valeurs,
    );
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: `Caisse « ${nom} » ajoutée.` };
}

export async function basculerCaisse(restaurantId: string, caisseId: string, actif: boolean) {
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase
    .from("caisses")
    .update({ actif })
    .eq("id", caisseId)
    .eq("restaurant_id", restaurantId);
  rafraichir(restaurant.slug);
}

// -----------------------------------------------------------------------------
// Sessions : ouverture et clôture signées par le code employé
// -----------------------------------------------------------------------------
export async function ouvrirSession(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["caisseId", "fond"]);
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const caisse = String(formData.get("caisseId") ?? "");
  const fond = analyserMontant(String(formData.get("fond") || "0"), restaurant.devise);
  const code = String(formData.get("code") ?? "");
  if (!z.uuid().safeParse(caisse).success) {
    return erreurSimple("DONNEES_INVALIDES", "Choisissez une caisse.", valeurs);
  }
  if (fond === null || fond < 0) {
    return erreurSimple("DONNEES_INVALIDES", "Fond de caisse invalide.", valeurs);
  }
  if (!CODE.test(code))
    return erreurSimple("DONNEES_INVALIDES", "Saisissez votre code employé.", valeurs);
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("ouvrir_session_caisse", { caisse, fond, code });
  if (error) {
    return erreurSimple(
      "SERVICE_INDISPONIBLE",
      messageBase(error, "Ouverture impossible."),
      valeurs,
    );
  }
  const resultat = data as { ok: boolean; message?: string };
  if (!resultat.ok)
    return erreurSimple("DONNEES_INVALIDES", resultat.message ?? "Code incorrect.", valeurs);
  rafraichir(restaurant.slug);
  return { ok: true, message: "Caisse ouverte." };
}

export async function cloturerSession(
  restaurantId: string,
  sessionId: string,
  moyens: string[],
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, [...moyens.map((m) => `compte_${m}`), "prenom"]);
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const comptes: Record<string, number> = {};
  for (const moyen of moyens) {
    // Case laissée vide : rien compté pour ce moyen.
    const saisi = String(formData.get(`compte_${moyen}`) ?? "").trim();
    const montant = saisi === "" ? 0 : analyserMontant(saisi, restaurant.devise);
    if (montant === null || montant < 0) {
      return erreurSimple("DONNEES_INVALIDES", "Montant compté invalide.", valeurs);
    }
    comptes[moyen] = montant;
  }
  const prenom = String(formData.get("prenom") ?? "").trim();
  if (prenom.length > 80) {
    return erreurSimple("DONNEES_INVALIDES", "Prénom trop long (80 caractères).", valeurs);
  }
  const code = String(formData.get("code") ?? "");
  if (!CODE.test(code))
    return erreurSimple("DONNEES_INVALIDES", "Saisissez votre code employé.", valeurs);
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("cloturer_session_caisse", {
    session: sessionId,
    comptes,
    // Gardé dans la colonne « commentaire », avec les commentaires des anciennes clôtures.
    commentaire: prenom,
    code,
  });
  if (error) {
    return erreurSimple("SERVICE_INDISPONIBLE", messageBase(error, "Clôture impossible."), valeurs);
  }
  const resultat = data as { ok: boolean; message?: string };
  if (!resultat.ok)
    return erreurSimple("DONNEES_INVALIDES", resultat.message ?? "Code incorrect.", valeurs);
  rafraichir(restaurant.slug);
  redirect(`/app/${restaurant.slug}/caisse/sessions/${sessionId}`);
}

// -----------------------------------------------------------------------------
// Commande impayée clôturée à la main (R9.16)
// -----------------------------------------------------------------------------
export async function cloturerCommandeImpayee(
  restaurantId: string,
  commandeId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["commentaire"]);
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const commentaire = String(formData.get("commentaire") ?? "").trim();
  const code = String(formData.get("code") ?? "");
  if (commentaire.length > 200) {
    return erreurSimple("DONNEES_INVALIDES", "Commentaire trop long (200 caractères).", valeurs);
  }
  if (!CODE.test(code))
    return erreurSimple("DONNEES_INVALIDES", "Saisissez votre code employé.", valeurs);
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("cloturer_commande_impayee", {
    commande: commandeId,
    commentaire,
    code,
  });
  if (error) {
    return erreurSimple("SERVICE_INDISPONIBLE", messageBase(error, "Clôture impossible."), valeurs);
  }
  const resultat = data as { ok: boolean; message?: string };
  if (!resultat.ok)
    return erreurSimple("DONNEES_INVALIDES", resultat.message ?? "Code incorrect.", valeurs);
  rafraichir(restaurant.slug);
  return { ok: true, message: "Commande clôturée comme non payée." };
}

// -----------------------------------------------------------------------------
// Responsables et envoi du chiffre du jour (R9.17)
// -----------------------------------------------------------------------------
const schemaResponsable = z
  .object({
    prenom: z.string().trim().min(1, "Le prénom est obligatoire.").max(60),
    nom: z.string().trim().max(60),
    email: z
      .string()
      .trim()
      .max(254)
      .refine((v) => v === "" || z.email().safeParse(v).success, "Adresse e-mail invalide."),
    whatsapp: z
      .string()
      .transform((v) => v.replace(/[\s.-]/g, ""))
      .refine(
        (v) => v === "" || /^\+[1-9]\d{6,14}$/.test(v),
        "Numéro au format international : +221…",
      ),
  })
  .refine((v) => v.email !== "" || v.whatsapp !== "", "Indiquez un e-mail ou un numéro WhatsApp.");

export async function ajouterResponsable(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["prenom", "nom", "email", "whatsapp"]);
  const analyse = schemaResponsable.safeParse({
    prenom: formData.get("prenom") ?? "",
    nom: formData.get("nom") ?? "",
    email: formData.get("email") ?? "",
    whatsapp: formData.get("whatsapp") ?? "",
  });
  if (!analyse.success) {
    return erreurSimple(
      "DONNEES_INVALIDES",
      analyse.error.issues[0]?.message ?? "Saisie invalide.",
      valeurs,
    );
  }
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase.from("responsables").insert({
    restaurant_id: restaurantId,
    prenom: analyse.data.prenom,
    nom: analyse.data.nom,
    email: analyse.data.email || null,
    whatsapp: analyse.data.whatsapp || null,
  });
  if (error) {
    return erreurSimple(
      "SERVICE_INDISPONIBLE",
      error.message.startsWith("new row violates")
        ? "Vous n'avez pas le droit de gérer les responsables."
        : "Ajout impossible.",
      valeurs,
    );
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: `${analyse.data.prenom} ajouté(e) aux responsables.` };
}

export async function supprimerResponsable(restaurantId: string, responsableId: string) {
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase
    .from("responsables")
    .delete()
    .eq("id", responsableId)
    .eq("restaurant_id", restaurantId);
  rafraichir(restaurant.slug);
}

const jourAffiche = (jour: string) => jour.split("-").reverse().join("/");

/** Envoie le chiffre du jour (ou d'une caisse) par e-mail à un responsable. */
export async function envoyerChiffreEmail(
  restaurantId: string,
  responsableId: string,
  jour: string | null,
  caisse: string | null,
): Promise<EtatFormulaire> {
  const donnees = await texteDuJour(restaurantId, jour, caisse);
  if (!donnees)
    return erreurSimple("ACCES_REFUSE", "Vous n'avez pas le droit d'envoyer le chiffre.");
  const responsable = (await responsablesRestaurant(restaurantId)).find(
    (r) => r.id === responsableId,
  );
  if (!responsable?.email)
    return erreurSimple("DONNEES_INVALIDES", "Ce responsable n'a pas d'e-mail.");
  const envoi = await envoyerEmail({
    a: responsable.email,
    repondreA: adresseEatresto("restaurants"),
    sujet: `${donnees.restaurant.nom} : chiffre du ${jourAffiche(donnees.globale.jour)} · eatresto.com`,
    contenu: {
      titre: `${donnees.restaurant.nom} : chiffre du ${jourAffiche(donnees.globale.jour)}`,
      avant: [`Bonjour ${responsable.prenom},`, "Voici le chiffre envoyé depuis eatresto.com :"],
      preformate: donnees.texte,
    },
  });
  if (!envoi.ok) return erreurSimple("SERVICE_INDISPONIBLE", envoi.message);
  const supabase = await creerClientServeur();
  await supabase.from("envois_rapports").insert({
    restaurant_id: restaurantId,
    responsable_id: responsableId,
    canal: "email",
    jour: donnees.globale.jour,
    portee: caisse ?? "caisse globale",
  });
  return { ok: true, message: `Envoyé par e-mail à ${responsable.prenom}.` };
}

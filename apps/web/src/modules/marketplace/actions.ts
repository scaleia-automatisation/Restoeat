"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import {
  numeroCommande,
  schemaCommandeBorne,
  schemaCommandeEnLigne,
  type CommandeBorne,
  type CommandeEnLigne,
  type NumeroDeCommande,
} from "@restoeat/shared";
import { superAdminVerifie } from "@/lib/auth/super-admin";
import { adresseEatresto, envoyerEmail } from "@/lib/email";
import { lireEnvPublic } from "@/lib/env";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";
import { erreurSimple, valeursSaisies, type EtatFormulaire } from "@/lib/formulaire";
import { journaliser } from "@/lib/journal";
import { adresseIp } from "@/lib/requete";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { jetonBorne } from "@/modules/borne/requetes";
import { envoyerImage } from "@/modules/catalogue/images";
import {
  detailProduit,
  produitPourComposition,
  type Vitrine,
} from "@/modules/marketplace/requetes";
import { mesPermissions, restaurantParId } from "@/modules/restaurants/requetes";

const REFUS = "Vous n'avez pas le droit de modifier la vitrine.";
const REFUS_ADMIN = "Accès réservé au Super Admin avec double authentification.";
const PRESENCES = ["aucune", "vitrine", "commande"] as const;

async function restaurantModifiable(restaurantId: string) {
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) return null;
  const [restaurant, permissions] = await Promise.all([
    restaurantParId(restaurantId),
    mesPermissions(restaurantId),
  ]);
  if (!restaurant || !(permissions as string[]).includes("parametres.modifier")) return null;
  return restaurant;
}

function rafraichir(slug: string) {
  revalidatePath(`/app/${slug}`, "layout");
  revalidatePath("/", "layout");
}

// -----------------------------------------------------------------------------
// Vitrine du restaurant (R17.9)
// -----------------------------------------------------------------------------
export async function enregistrerVitrine(
  restaurantId: string,
  cuisinesProposees: string[],
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(
    formData,
    ["presence", "description"],
    cuisinesProposees.map((id) => `cuisine_${id}`),
  );
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const presence = String(formData.get("presence") ?? "");
  if (!(PRESENCES as readonly string[]).includes(presence)) {
    return erreurSimple("DONNEES_INVALIDES", "Choisissez la présence sur la marketplace.", valeurs);
  }
  const description = String(formData.get("description") ?? "").trim();
  if (description.length > 1000) {
    return erreurSimple(
      "DONNEES_INVALIDES",
      "Description trop longue (1 000 caractères).",
      valeurs,
    );
  }
  const cuisines = cuisinesProposees.filter((id) => formData.get(`cuisine_${id}`) === "on");
  if (cuisines.length > 3) {
    return erreurSimple("DONNEES_INVALIDES", "Choisissez trois cuisines au maximum.", valeurs);
  }
  const [logo, couverture] = await Promise.all([
    envoyerImage(restaurantId, formData.get("logo"), "vitrine"),
    envoyerImage(restaurantId, formData.get("couverture"), "vitrine"),
  ]);
  if ("erreur" in logo) return erreurSimple("DONNEES_INVALIDES", logo.erreur, valeurs);
  if ("erreur" in couverture) return erreurSimple("DONNEES_INVALIDES", couverture.erreur, valeurs);

  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("restaurants")
    .update({
      presence_marketplace: presence,
      description_vitrine: description || null,
      ...(logo.chemin ? { logo_chemin: logo.chemin } : {}),
      ...(couverture.chemin ? { couverture_chemin: couverture.chemin } : {}),
    })
    .eq("id", restaurantId)
    .select("id");
  if (error || !data?.length) {
    return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible.", valeurs);
  }
  const { error: erreurCuisines } = await supabase.rpc("definir_cuisines_restaurant", {
    restaurant: restaurantId,
    cuisines,
  });
  if (erreurCuisines) {
    return erreurSimple(
      "DONNEES_INVALIDES",
      erreurCuisines.code === "22023" ? erreurCuisines.message : "Cuisines non enregistrées.",
      valeurs,
    );
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: "Vitrine enregistrée." };
}

// -----------------------------------------------------------------------------
// Produit vedette de la bannière « à la une » (R17.11) : choisi par le restaurant
// -----------------------------------------------------------------------------
export async function choisirProduitVedette(
  restaurantId: string,
  produitsProposes: string[],
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["produit_vedette"]);
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const choix = String(formData.get("produit_vedette") ?? "");
  // « » : choix automatique. Sinon, un des produits en ligne proposés (la base revérifie
  // qu'il appartient bien au restaurant).
  if (choix !== "" && !produitsProposes.includes(choix)) {
    return erreurSimple(
      "DONNEES_INVALIDES",
      "Choisissez un produit de votre carte en ligne.",
      valeurs,
    );
  }
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("restaurants")
    .update({ produit_vedette_id: choix || null })
    .eq("id", restaurantId)
    .select("id");
  if (error || !data?.length) {
    return erreurSimple(
      error?.code === "22023" ? "DONNEES_INVALIDES" : "SERVICE_INDISPONIBLE",
      error?.code === "22023" ? error.message : "Enregistrement impossible.",
      valeurs,
    );
  }
  rafraichir(restaurant.slug);
  return {
    ok: true,
    message: choix
      ? "Produit vedette enregistré."
      : "Produit vedette choisi automatiquement (premier produit en ligne avec photo).",
  };
}

export async function ajouterPhotoVitrine(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["legende"]);
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const legende = String(formData.get("legende") ?? "").trim();
  if (legende.length > 120) {
    return erreurSimple("DONNEES_INVALIDES", "Légende trop longue (120 caractères).", valeurs);
  }
  const photo = await envoyerImage(restaurantId, formData.get("photo"), "vitrine");
  if ("erreur" in photo) return erreurSimple("DONNEES_INVALIDES", photo.erreur, valeurs);
  if (!photo.chemin) return erreurSimple("DONNEES_INVALIDES", "Choisissez une photo.", valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase.from("photos_vitrine").insert({
    restaurant_id: restaurantId,
    chemin: photo.chemin,
    legende: legende || null,
  });
  if (error) {
    return erreurSimple(
      "DONNEES_INVALIDES",
      error.code === "22023" ? error.message : "Photo non enregistrée.",
      valeurs,
    );
  }
  rafraichir(restaurant.slug);
  return { ok: true, message: "Photo ajoutée." };
}

export async function supprimerPhotoVitrine(restaurantId: string, photoId: string): Promise<void> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase
    .from("photos_vitrine")
    .delete()
    .eq("id", photoId)
    .eq("restaurant_id", restaurantId);
  rafraichir(restaurant.slug);
}

// -----------------------------------------------------------------------------
// Super Admin : catégories de cuisine et mises en avant (R17.11)
// -----------------------------------------------------------------------------
function slugDepuis(nom: string): string {
  return nom
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

const schemaCuisine = z.object({
  nom: z.string().trim().min(1, "Indiquez le nom.").max(60, "60 caractères au maximum."),
  position: z.coerce.number().int().min(0).max(999).default(0),
});

export async function ajouterCategorieCuisine(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["nom", "position"]);
  const administrateur = await superAdminVerifie();
  if (!administrateur) return erreurSimple("ACCES_REFUSE", REFUS_ADMIN, valeurs);
  const analyse = schemaCuisine.safeParse({
    nom: formData.get("nom"),
    position: formData.get("position") || undefined,
  });
  if (!analyse.success) {
    return erreurSimple(
      "DONNEES_INVALIDES",
      analyse.error.issues[0]?.message ?? "Saisie invalide.",
      valeurs,
    );
  }
  const slug = slugDepuis(analyse.data.nom);
  if (!slug) return erreurSimple("DONNEES_INVALIDES", "Nom invalide.", valeurs);
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("categories_cuisine")
    .insert({ nom: analyse.data.nom, slug, position: analyse.data.position })
    .select("id")
    .single();
  if (error) {
    return erreurSimple(
      "DONNEES_INVALIDES",
      error.code === "23505" ? "Cette catégorie existe déjà." : "Ajout impossible.",
      valeurs,
    );
  }
  await journaliser({
    action: "marketplace.cuisine_ajoutee",
    acteurId: administrateur.id,
    acteurType: "super_admin",
    cibleTable: "categories_cuisine",
    cibleId: data.id,
    details: { nom: analyse.data.nom },
    adresseIp: await adresseIp(),
  });
  revalidatePath("/admin/marketplace");
  revalidatePath("/");
  return { ok: true, message: `Catégorie « ${analyse.data.nom} » ajoutée.` };
}

export async function basculerCategorieCuisine(id: string, actif: boolean): Promise<void> {
  const administrateur = await superAdminVerifie();
  if (!administrateur) return;
  const supabase = await creerClientServeur();
  const { error } = await supabase.from("categories_cuisine").update({ actif }).eq("id", id);
  if (!error) {
    await journaliser({
      action: actif ? "marketplace.cuisine_activee" : "marketplace.cuisine_desactivee",
      acteurId: administrateur.id,
      acteurType: "super_admin",
      cibleTable: "categories_cuisine",
      cibleId: id,
      adresseIp: await adresseIp(),
    });
  }
  revalidatePath("/admin/marketplace");
  revalidatePath("/");
}

const schemaMiseEnAvant = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Indiquez l'adresse du restaurant (ex. chez-awa)."),
  titre: z.string().trim().max(80, "80 caractères au maximum.").default(""),
  produit: z.string().trim().max(120, "120 caractères au maximum.").default(""),
  jours: z.coerce.number().int().min(1, "Au moins 1 jour.").max(365, "365 jours au maximum."),
});

/** Nom comparé sans accents, majuscules ni espaces en trop (« poulet dg » = « Poulet DG »). */
function normaliserNom(nom: string): string {
  return nom.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}

export async function ajouterMiseEnAvant(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["slug", "titre", "produit", "jours"]);
  const administrateur = await superAdminVerifie();
  if (!administrateur) return erreurSimple("ACCES_REFUSE", REFUS_ADMIN, valeurs);
  const analyse = schemaMiseEnAvant.safeParse({
    slug: formData.get("slug"),
    titre: formData.get("titre") ?? "",
    produit: formData.get("produit") ?? "",
    jours: formData.get("jours"),
  });
  if (!analyse.success) {
    return erreurSimple(
      "DONNEES_INVALIDES",
      analyse.error.issues[0]?.message ?? "Saisie invalide.",
      valeurs,
    );
  }
  const supabase = await creerClientServeur();
  const { data: restaurant } = await supabase
    .from("restaurants")
    .select("id, nom")
    .eq("slug", analyse.data.slug)
    .maybeSingle();
  if (!restaurant) return erreurSimple("DONNEES_INVALIDES", "Restaurant introuvable.", valeurs);
  // Produit vedette (bannière) : cherché par son nom dans la vitrine publique du restaurant,
  // ce qui garantit qu'il est en vente en ligne.
  let produitId: string | null = null;
  if (analyse.data.produit) {
    const { data: vitrine } = await supabase.rpc("vitrine_restaurant", {
      slug_restaurant: analyse.data.slug,
    });
    const cherche = normaliserNom(analyse.data.produit);
    const produit = ((vitrine as Vitrine | null)?.produits ?? []).find(
      (p) => normaliserNom(p.nom) === cherche,
    );
    if (!produit) {
      return erreurSimple(
        "DONNEES_INVALIDES",
        "Produit introuvable dans la vitrine de ce restaurant (vérifiez son nom et qu'il est visible en ligne).",
        valeurs,
      );
    }
    produitId = produit.id;
  }
  const fin = new Date(Date.now() + analyse.data.jours * 86_400_000).toISOString();
  const { data, error } = await supabase
    .from("mises_en_avant")
    .insert({
      restaurant_id: restaurant.id,
      titre: analyse.data.titre || null,
      produit_id: produitId,
      fin,
    })
    .select("id")
    .single();
  if (error) return erreurSimple("SERVICE_INDISPONIBLE", "Ajout impossible.", valeurs);
  await journaliser({
    action: "marketplace.mise_en_avant",
    acteurId: administrateur.id,
    acteurType: "super_admin",
    restaurantId: restaurant.id,
    cibleTable: "mises_en_avant",
    cibleId: data.id,
    details: { jours: analyse.data.jours, produit_id: produitId },
    adresseIp: await adresseIp(),
  });
  revalidatePath("/admin/marketplace");
  revalidatePath("/");
  return { ok: true, message: `${restaurant.nom} est à la une.` };
}

export async function retirerMiseEnAvant(id: string): Promise<void> {
  const administrateur = await superAdminVerifie();
  if (!administrateur) return;
  const supabase = await creerClientServeur();
  const { error } = await supabase.from("mises_en_avant").delete().eq("id", id);
  if (!error) {
    await journaliser({
      action: "marketplace.mise_en_avant_retiree",
      acteurId: administrateur.id,
      acteurType: "super_admin",
      cibleTable: "mises_en_avant",
      cibleId: id,
      adresseIp: await adresseIp(),
    });
  }
  revalidatePath("/admin/marketplace");
  revalidatePath("/");
}

// -----------------------------------------------------------------------------
// Commande en ligne d'un visiteur (R17.3, R17.7) : la base vérifie et recalcule tout.
// -----------------------------------------------------------------------------
type ResultatCommande = { ok: true; code: string } | { ok: false; message: string };
type ResultatBorne =
  /** `ticket` : une imprimante est prête à le sortir. */
  { ok: true; numero: string; ticket: boolean } | { ok: false; message: string };
type CommandeEnregistree = NumeroDeCommande & {
  code_suivi: string;
  restaurant: string;
  email: string | null;
};

function contenuLignes(lignes: z.output<typeof schemaCommandeEnLigne>["lignes"]) {
  return lignes.map((ligne) => ({
    produit_id: ligne.produitId,
    variante_id: ligne.varianteId,
    quantite: ligne.quantite,
    instructions: ligne.instructions,
    options: ligne.options.map((option) => ({
      choix_id: option.choixId,
      quantite: option.quantite,
    })),
  }));
}

/** Ce que la base refuse est écrit pour le client ; le reste est un problème de connexion. */
function messageRefus(error: { code?: string; message: string } | null): string {
  return error?.code && ["22023", "P0002"].includes(error.code)
    ? error.message
    : "Commande non envoyée. Vérifiez la connexion puis réessayez.";
}

/** Contenu envoyé à la base : les prix ne sont jamais envoyés, le serveur les calcule. */
function contenuCommande(commande: z.output<typeof schemaCommandeEnLigne>) {
  return {
    cle: commande.cle,
    mode: commande.mode,
    programmee_pour: commande.programmeePour,
    client: commande.client,
    livraison: commande.livraison && {
      adresse: commande.livraison.adresse,
      indications: commande.livraison.indications,
      latitude: commande.livraison.latitude,
      longitude: commande.livraison.longitude,
      quartier_id: commande.livraison.quartierId,
    },
    instructions: commande.instructions,
    code_promo: commande.codePromo || null,
    carte_fidelite: commande.carteFidelite || null,
    utiliser_points: commande.utiliserPoints,
    lignes: contenuLignes(commande.lignes),
  };
}

/** E-mail de confirmation avec le lien de suivi (B20). Un échec n'annule pas la commande. */
async function confirmerParEmail(resultat: {
  numero: string;
  code_suivi: string;
  restaurant: string;
  email: string | null;
}) {
  if (!resultat.email) return;
  const lien = `${lireEnvPublic().NEXT_PUBLIC_APP_URL}/suivi/${resultat.code_suivi}`;
  await envoyerEmail({
    a: resultat.email,
    repondreA: adresseEatresto("commande"),
    sujet: `Commande n° ${resultat.numero} chez ${resultat.restaurant} · eatresto.com`,
    contenu: {
      titre: `Commande n° ${resultat.numero} bien reçue`,
      avant: [
        "Bonjour,",
        `Votre commande n° ${resultat.numero} chez ${resultat.restaurant} est bien reçue sur eatresto.com.`,
      ],
      bouton: { libelle: "Suivre ma commande", href: lien },
      apres: [
        `Une question sur cette commande ? Répondez à cet e-mail ou écrivez à ${adresseEatresto("commande")}.`,
        "Merci et à bientôt sur eatresto.com.",
      ],
    },
  });
}

async function enregistrerEnLigne(
  appel: "commander_en_ligne" | "commander_par_qr",
  parametres: Record<string, unknown>,
  slug: string | null,
): Promise<ResultatCommande> {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc(appel, parametres);
  // Code promo refusé : la base répond sans erreur pour compter l'essai (R9.19).
  const refus = (data as { erreur?: string } | null)?.erreur;
  if (refus) return { ok: false, message: `${refus}.` };
  const resultat = data as CommandeEnregistree | null;
  if (error || !resultat) return { ok: false, message: messageRefus(error) };
  await confirmerParEmail({ ...resultat, numero: numeroCommande(resultat) });
  if (slug) revalidatePath(`/app/${slug}`, "layout");
  return { ok: true, code: resultat.code_suivi };
}

export async function passerCommandeEnLigne(
  slug: string,
  saisie: CommandeEnLigne,
): Promise<ResultatCommande> {
  const analyse = schemaCommandeEnLigne.safeParse(saisie);
  if (!analyse.success) {
    return { ok: false, message: analyse.error.issues[0]?.message ?? "Commande invalide." };
  }
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug))
    return { ok: false, message: "Restaurant introuvable." };
  if (analyse.data.mode === "sur_place") {
    return { ok: false, message: "Scannez le QR code de votre table pour commander sur place." };
  }
  return enregistrerEnLigne(
    "commander_en_ligne",
    { slug_restaurant: slug, contenu: contenuCommande(analyse.data) },
    slug,
  );
}

/** Commande passée sur la borne du restaurant : à payer au comptoir, ticket immédiat (R17.23). */
export async function passerCommandeALaBorne(
  slug: string,
  saisie: CommandeBorne,
): Promise<ResultatBorne> {
  const analyse = schemaCommandeBorne.safeParse(saisie);
  if (!analyse.success) {
    return { ok: false, message: analyse.error.issues[0]?.message ?? "Commande invalide." };
  }
  const { cle, mode, paiement, client, codePromo, carteFidelite, lignes } = analyse.data;
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("commander_a_la_borne", {
    slug_restaurant: slug,
    jeton_borne: await jetonBorne(),
    contenu: {
      cle,
      mode,
      paiement,
      client,
      code_promo: codePromo || null,
      carte_fidelite: carteFidelite || null,
      lignes: contenuLignes(lignes),
    },
  });
  const refus = (data as { erreur?: string } | null)?.erreur;
  if (refus) return { ok: false, message: `${refus}.` };
  const resultat = data as (CommandeEnregistree & { ticket: boolean }) | null;
  if (error || !resultat) return { ok: false, message: messageRefus(error) };
  const numero = numeroCommande(resultat);
  // Le client attend devant la borne : l'e-mail part après la réponse.
  after(() => confirmerParEmail({ ...resultat, numero }));
  revalidatePath(`/app/${slug}`, "layout");
  return { ok: true, numero, ticket: resultat.ticket };
}

/** Commande depuis le QR code d'une table ou d'un chevalet (R13.5) : sur place, servie à table. */
export async function passerCommandeParQr(
  jeton: string,
  saisie: CommandeEnLigne,
): Promise<ResultatCommande> {
  const analyse = schemaCommandeEnLigne.safeParse({ ...saisie, mode: "sur_place" });
  if (!analyse.success) {
    return { ok: false, message: analyse.error.issues[0]?.message ?? "Commande invalide." };
  }
  if (!/^[0-9a-f]{32}$/.test(jeton))
    return { ok: false, message: "Ce QR code n'est plus valable." };
  const contenu = { ...contenuCommande(analyse.data), livraison: null, programmee_pour: null };
  return enregistrerEnLigne("commander_par_qr", { jeton, contenu }, null);
}

/** Étapes et variantes d'un produit public, chargées quand le client le touche sur la borne. */
export async function produitAComposer(slug: string, produitId: string) {
  const detail = await detailProduit(slug, produitId);
  return detail ? produitPourComposition(detail) : null;
}

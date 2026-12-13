"use server";

import { redirect } from "next/navigation";
import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import {
  analyserMontant,
  schemaAccesSupport,
  schemaChangementStatut,
  schemaCoordonneesPaiement,
  schemaPaiementManuel,
  schemaParametresPlateforme,
  type Devise,
} from "@restoeat/shared";
import { superAdminVerifie } from "@/lib/auth/super-admin";
import {
  donneesFormulaire,
  erreurSimple,
  erreurValidation,
  valeursSaisies,
  type EtatFormulaire,
} from "@/lib/formulaire";
import { journaliser } from "@/lib/journal";
import { adresseIp } from "@/lib/requete";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { ETIQUETTE_CONTACT_SUPPORT } from "@/modules/legal/contact-public";
import { enregistrerInfosRestaurant } from "@/modules/restaurants/infos";

const REFUS = "Accès réservé au Super Admin avec double authentification.";

/** Ouvre un accès support (motif obligatoire, durée limitée) puis entre dans le restaurant. */
export async function ouvrirAccesSupport(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["motif", "mode", "duree"]);
  const analyse = schemaAccesSupport.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  if (!(await superAdminVerifie())) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);

  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("ouvrir_acces_support", {
    restaurant: restaurantId,
    motif_acces: analyse.data.motif,
    mode_acces: analyse.data.mode,
    duree_minutes: analyse.data.duree,
  });
  const { data: restaurant } = await supabase
    .from("restaurants")
    .select("slug")
    .eq("id", restaurantId)
    .maybeSingle();
  if (error || !restaurant) {
    return erreurSimple("SERVICE_INDISPONIBLE", "Ouverture de l'accès impossible.", valeurs);
  }
  redirect(`/app/${restaurant.slug}`);
}

/** Met fin à un accès support (depuis l'administration ou le bandeau de l'espace restaurant). */
export async function fermerAccesSupport(accesId: string, retour: string): Promise<void> {
  if (await superAdminVerifie()) {
    const supabase = await creerClientServeur();
    await supabase.rpc("fermer_acces_support", { acces: accesId });
  }
  revalidatePath("/admin", "layout");
  redirect(retour.startsWith("/admin") ? retour : "/admin/restaurants");
}

/** Le Super Admin modifie les informations d'un restaurant (journalisé). */
export async function modifierRestaurantAdmin(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const administrateur = await superAdminVerifie();
  if (!administrateur) return erreurSimple("ACCES_REFUSE", REFUS);
  return enregistrerInfosRestaurant({
    restaurantId,
    formData,
    autoriser: async () => ({
      acteurId: administrateur.id,
      acteurType: "super_admin",
      accesSupportId: null,
    }),
    cheminsARevalider: (restaurant) => [
      `/admin/restaurants/${restaurant.id}`,
      `/app/${restaurant.slug}`,
    ],
  });
}

export async function enregistrerParametresPlateforme(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, [
    "contactNom",
    "contactEmail",
    "contactTelephone",
    "delaiGraceJours",
  ]);
  const analyse = schemaParametresPlateforme.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const administrateur = await superAdminVerifie();
  if (!administrateur) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);

  const supabase = await creerClientServeur();
  const mises = [
    {
      cle: "contact_support",
      valeur: {
        nom: analyse.data.contactNom,
        email: analyse.data.contactEmail,
        telephone: analyse.data.contactTelephone,
      },
    },
    { cle: "delai_grace_jours", valeur: analyse.data.delaiGraceJours },
  ];
  for (const { cle, valeur } of mises) {
    const { data, error } = await supabase
      .from("parametres_plateforme")
      .update({ valeur, maj_par: administrateur.id })
      .eq("cle", cle)
      .select("cle");
    if (error || !data?.length) {
      return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Réessayez.", valeurs);
    }
  }

  await journaliser({
    action: "plateforme.parametres_modifies",
    acteurId: administrateur.id,
    acteurType: "super_admin",
    cibleTable: "parametres_plateforme",
    details: { cles: mises.map((mise) => mise.cle) },
    adresseIp: await adresseIp(),
  });
  revalidatePath("/admin/parametres");
  revalidateTag(ETIQUETTE_CONTACT_SUPPORT, "max");
  return { ok: true, message: "Paramètres enregistrés.", valeurs };
}

// -----------------------------------------------------------------------------
// Abonnements (bloc B4)
// -----------------------------------------------------------------------------

function messageErreurBase(message: string | undefined, defaut: string): string {
  if (message?.includes("Motif obligatoire")) return "Indiquez le motif.";
  if (message?.includes("résilié")) return "Ce restaurant est résilié.";
  return defaut;
}

export async function enregistrerPaiementManuel(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["devise", "montant", "moyen", "reference", "mois"]);
  const analyse = schemaPaiementManuel.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  if (!(await superAdminVerifie())) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);

  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("admin_enregistrer_paiement", {
    restaurant: restaurantId,
    montant_paye: analyse.data.montant,
    devise_paiement: analyse.data.devise,
    moyen_paiement: analyse.data.moyen,
    reference_paiement: analyse.data.reference,
    nombre_mois: analyse.data.mois,
  });
  if (error) {
    return erreurSimple(
      "SERVICE_INDISPONIBLE",
      messageErreurBase(error.message, "Enregistrement impossible. Réessayez."),
      valeurs,
    );
  }
  revalidatePath(`/admin/restaurants/${restaurantId}`);
  return { ok: true, message: "Paiement enregistré : l'abonnement est prolongé." };
}

export async function changerStatutRestaurant(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["statut", "motif"]);
  const analyse = schemaChangementStatut.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  if (!(await superAdminVerifie())) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);

  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("admin_changer_statut_restaurant", {
    restaurant: restaurantId,
    nouveau: analyse.data.statut,
    motif_changement: analyse.data.motif,
  });
  if (error) {
    return erreurSimple(
      "SERVICE_INDISPONIBLE",
      messageErreurBase(error.message, "Changement impossible. Réessayez."),
      valeurs,
    );
  }
  revalidatePath(`/admin/restaurants/${restaurantId}`);
  return { ok: true, message: "Statut du restaurant modifié." };
}

export async function changerFormule(restaurantId: string, formData: FormData): Promise<void> {
  const code = formData.get("formule");
  if ((await superAdminVerifie()) && (code === "essentielle" || code === "premium")) {
    const supabase = await creerClientServeur();
    await supabase.rpc("admin_changer_formule", { restaurant: restaurantId, code_formule: code });
  }
  revalidatePath(`/admin/restaurants/${restaurantId}`);
}

export async function definirFonctionnalite(
  restaurantId: string,
  code: string,
  formData: FormData,
): Promise<void> {
  const choix = formData.get("etat");
  const activer = choix === "activee" ? true : choix === "desactivee" ? false : null;
  if ((await superAdminVerifie()) && /^[a-z_]+$/.test(code)) {
    const supabase = await creerClientServeur();
    await supabase.rpc("admin_definir_fonctionnalite", {
      restaurant: restaurantId,
      fonctionnalite: code,
      activer,
    });
  }
  revalidatePath(`/admin/restaurants/${restaurantId}`);
}

export async function enregistrerCoordonneesPaiement(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["orangeMoney", "wave", "virement"]);
  const analyse = schemaCoordonneesPaiement.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const administrateur = await superAdminVerifie();
  if (!administrateur) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);

  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("parametres_plateforme")
    .update({
      valeur: {
        orange_money: analyse.data.orangeMoney || null,
        wave: analyse.data.wave || null,
        virement: analyse.data.virement || null,
      },
      maj_par: administrateur.id,
    })
    .eq("cle", "paiement_manuel")
    .select("cle");
  if (error || !data?.length) {
    return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Réessayez.", valeurs);
  }
  await journaliser({
    action: "plateforme.parametres_modifies",
    acteurId: administrateur.id,
    acteurType: "super_admin",
    cibleTable: "parametres_plateforme",
    details: { cles: ["paiement_manuel"] },
    adresseIp: await adresseIp(),
  });
  revalidatePath("/admin/parametres");
  return { ok: true, message: "Coordonnées de paiement enregistrées.", valeurs };
}

/** Prix d'une formule dans une devise (montant en unités minimales, prix Stripe facultatif). */
export async function modifierPrixFormule(
  planId: string,
  devise: Devise,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const saisie = String(formData.get("montant") ?? "");
  const stripe = String(formData.get("stripePriceId") ?? "").trim();
  const valeurs = { montant: saisie, stripePriceId: stripe };
  const montant = analyserMontant(saisie, devise);
  if (montant === null || montant < 0) {
    return erreurValidation(
      new z.ZodError([
        { code: "custom", path: ["montant"], message: "Montant invalide.", input: saisie },
      ]),
      valeurs,
    );
  }
  if (stripe && !/^price_[A-Za-z0-9]+$/.test(stripe)) {
    return erreurValidation(
      new z.ZodError([
        {
          code: "custom",
          path: ["stripePriceId"],
          message: "Identifiant Stripe invalide (price_…).",
          input: stripe,
        },
      ]),
      valeurs,
    );
  }
  const administrateur = await superAdminVerifie();
  if (!administrateur) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("prix_plans")
    .update({ montant_mensuel: montant, stripe_price_id: stripe || null })
    .eq("plan_id", planId)
    .eq("devise", devise)
    .select("plan_id");
  if (error || !data?.length) {
    return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Réessayez.", valeurs);
  }
  await journaliser({
    action: "abonnement.prix_modifie",
    acteurId: administrateur.id,
    acteurType: "super_admin",
    cibleTable: "prix_plans",
    cibleId: planId,
    details: { devise, montant },
    adresseIp: await adresseIp(),
  });
  revalidatePath("/admin/abonnements");
  return { ok: true, message: "Prix enregistré.", valeurs };
}

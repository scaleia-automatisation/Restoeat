"use server";

import { revalidatePath } from "next/cache";
import { analyserMontant, type Devise } from "@restoeat/shared";
import { erreurSimple, valeursSaisies, type EtatFormulaire } from "@/lib/formulaire";
import { creerClientServeur } from "@/lib/supabase/serveur";

type ErreurBase = { code?: string; message: string } | null;

function etatErreur(error: ErreurBase, valeurs?: Record<string, string>): EtatFormulaire {
  if (error?.code === "42501") {
    return erreurSimple(
      "ACCES_REFUSE",
      error.message.includes("formule Premium")
        ? `${error.message}.`
        : error.message === "Accès refusé"
          ? "Réservé aux responsables de l'organisation."
          : `${error.message}.`,
      valeurs,
    );
  }
  if (error?.code === "22023" || error?.code === "P0002") {
    return erreurSimple("DONNEES_INVALIDES", `${error.message}.`, valeurs);
  }
  return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Réessayez.", valeurs);
}

function rafraichir(slug: string) {
  revalidatePath(`/app/${slug}`, "layout");
}

/** Nom du groupe et autorisation des surcharges locales (R18.2). */
export async function reglerOrganisation(
  slug: string,
  organisationId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["nom"], ["surcharges"]);
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("regler_organisation", {
    organisation: organisationId,
    nom_organisation: String(formData.get("nom") ?? ""),
    surcharges_autorisees: formData.get("surcharges") === "on",
  });
  if (error) return etatErreur(error, valeurs);
  rafraichir(slug);
  return { ok: true, message: "Organisation enregistrée." };
}

/** Rattache un autre restaurant du propriétaire au groupe (R18.1). */
export async function rattacherRestaurant(
  slug: string,
  organisationId: string,
  restaurantId: string,
): Promise<EtatFormulaire> {
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("rattacher_restaurant", {
    organisation: organisationId,
    restaurant: restaurantId,
  });
  if (error) return etatErreur(error);
  rafraichir(slug);
  return { ok: true, message: "Restaurant rattaché au groupe." };
}

/** Crée ou modifie un produit commun ; les changements se répercutent sur les restaurants. */
export async function enregistrerProduitCommun(
  slug: string,
  organisationId: string,
  devise: Devise,
  produitId: string | null,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["nom", "description", "prix", "categorie"], ["actif"]);
  const prix = analyserMontant(String(formData.get("prix") ?? ""), devise);
  if (prix === null || prix < 0) {
    return erreurSimple("DONNEES_INVALIDES", "Prix invalide.", valeurs);
  }
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("enregistrer_produit_organisation", {
    organisation: organisationId,
    produit: produitId,
    nom_produit: String(formData.get("nom") ?? ""),
    description_produit: String(formData.get("description") ?? ""),
    prix_produit: prix,
    categorie_produit: String(formData.get("categorie") ?? ""),
    actif_produit: produitId ? formData.get("actif") === "on" : true,
  });
  if (error) return etatErreur(error, valeurs);
  rafraichir(slug);
  return { ok: true, message: produitId ? "Produit commun mis à jour." : "Produit commun ajouté." };
}

/** Choisit les restaurants où le produit commun est proposé. */
export async function deployerProduitCommun(
  slug: string,
  produitId: string,
  restaurants: string[],
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const choisis = restaurants.filter((id) => formData.get(`r_${id}`) === "on");
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("deployer_produit_organisation", {
    produit: produitId,
    restaurants: choisis,
  });
  if (error) return etatErreur(error);
  rafraichir(slug);
  return {
    ok: true,
    message: `Proposé dans ${choisis.length} restaurant${choisis.length > 1 ? "s" : ""}.`,
  };
}

/** Prix spécifique d'un restaurant ; une case vide rétablit le prix commun (R18.2). */
export async function definirPrixRestaurant(
  slug: string,
  produitId: string,
  restaurantId: string,
  devise: Devise,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const saisie = String(formData.get("prix") ?? "").trim();
  const prix = saisie === "" ? null : analyserMontant(saisie, devise);
  if (saisie !== "" && (prix === null || prix < 0)) {
    return erreurSimple("DONNEES_INVALIDES", "Prix invalide.", { prix: saisie });
  }
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("definir_prix_restaurant", {
    produit: produitId,
    restaurant: restaurantId,
    prix_restaurant: prix,
  });
  if (error) return etatErreur(error, { prix: saisie });
  rafraichir(slug);
  return {
    ok: true,
    message: prix === null ? "Prix commun appliqué." : "Prix spécifique enregistré.",
  };
}

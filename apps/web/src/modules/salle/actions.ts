"use server";

import { revalidatePath } from "next/cache";
import {
  schemaChevalets,
  schemaModeCommande,
  schemaMoyenPaiement,
  schemaQuartiersLivraison,
  schemaTable,
} from "@restoeat/shared";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";
import {
  erreurChamps,
  erreurSimple,
  erreurValidation,
  valeursSaisies,
  type EtatFormulaire,
} from "@/lib/formulaire";
import { deplacer } from "@/lib/ordre";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { mesPermissions, restaurantParId } from "@/modules/restaurants/requetes";
import type { ModeCommande } from "./requetes";

const REFUS = "Vous n'avez pas le droit de modifier les paramètres.";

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

function messagePremium(message: string, defaut: string) {
  return message.includes("formule Premium") ? message : defaut;
}

// -----------------------------------------------------------------------------
// Moyens de paiement (R9.2)
// -----------------------------------------------------------------------------
export async function enregistrerMoyenPaiement(
  restaurantId: string,
  moyenId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["libelle"], ["actif", "enLigne"]);
  const analyse = schemaMoyenPaiement.safeParse({ libelle: formData.get("libelle") });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase
    .from("moyens_paiement")
    .update({
      libelle: analyse.data.libelle,
      actif: formData.get("actif") === "on",
      disponible_marketplace: formData.get("enLigne") === "on",
    })
    .eq("id", moyenId)
    .eq("restaurant_id", restaurantId);
  if (error)
    return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Réessayez.", valeurs);
  revalidatePath(`/app/${restaurant.slug}/parametres`);
  return { ok: true, message: `« ${analyse.data.libelle} » enregistré.` };
}

export async function ajouterMoyenPaiement(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["libelle"]);
  const analyse = schemaMoyenPaiement.safeParse({ libelle: formData.get("libelle") });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase.from("moyens_paiement").insert({
    restaurant_id: restaurantId,
    code: "autre",
    libelle: analyse.data.libelle,
    position: 1000,
  });
  if (error) return erreurSimple("SERVICE_INDISPONIBLE", "Ajout impossible. Réessayez.", valeurs);
  revalidatePath(`/app/${restaurant.slug}/parametres`);
  return { ok: true, message: `Moyen « ${analyse.data.libelle} » ajouté.` };
}

export async function supprimerMoyenPaiement(restaurantId: string, moyenId: string): Promise<void> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  // La règle d'accès ne laisse supprimer que les moyens ajoutés à la main.
  await supabase
    .from("moyens_paiement")
    .delete()
    .eq("id", moyenId)
    .eq("restaurant_id", restaurantId);
  revalidatePath(`/app/${restaurant.slug}/parametres`);
}

export async function deplacerMoyenPaiement(
  restaurantId: string,
  moyenId: string,
  sens: "haut" | "bas",
): Promise<void> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("moyens_paiement")
    .select("id")
    .eq("restaurant_id", restaurantId)
    .order("position")
    .order("libelle");
  const ordre = deplacer(
    (data ?? []).map((ligne) => ligne.id as string),
    moyenId,
    sens,
  );
  if (ordre) await supabase.rpc("ordonner_moyens_paiement", { restaurant: restaurantId, ordre });
  revalidatePath(`/app/${restaurant.slug}/parametres`);
}

// -----------------------------------------------------------------------------
// Modes de commande (R8.2)
// -----------------------------------------------------------------------------
export async function enregistrerModeCommande(
  restaurantId: string,
  mode: ModeCommande,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(
    formData,
    [
      "delaiMinimum",
      "fraisLivraison",
      "minimumCommande",
      "quartiers",
      "rayonKm",
      "modalitesRemise",
    ],
    ["actif"],
  );
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const analyse = schemaModeCommande(restaurant.devise).safeParse({
    actif: formData.get("actif") === "on",
    delaiMinimum: formData.get("delaiMinimum") ?? "",
    fraisLivraison: formData.get("fraisLivraison") ?? "",
    minimumCommande: formData.get("minimumCommande") ?? "",
    rayonKm: formData.get("rayonKm") ?? "",
    modalitesRemise: formData.get("modalitesRemise") ?? "",
  });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const supabase = await creerClientServeur();
  // Champ absent quand la ville du restaurant n'est pas dans la liste.
  const quartiersEnvoyes = mode === "livraison" ? formData.get("quartiers") : null;
  if (typeof quartiersEnvoyes === "string") {
    const quartiers = schemaQuartiersLivraison(restaurant.devise).safeParse(quartiersEnvoyes);
    if (!quartiers.success) {
      const message = quartiers.error.issues[0]?.message ?? "Quartiers invalides.";
      return erreurChamps({ quartiers: message }, valeurs);
    }
    const { error: refus } = await supabase.rpc("definir_quartiers_livraison", {
      restaurant: restaurantId,
      quartiers: quartiers.data,
    });
    if (refus) {
      return erreurChamps({ quartiers: "Quartiers non enregistrés. Réessayez." }, valeurs);
    }
  }
  const { error } = await supabase
    .from("modes_commande")
    .update({
      actif: analyse.data.actif,
      delai_minimum_minutes: analyse.data.delaiMinimum,
      ...(mode === "livraison"
        ? {
            frais_livraison: analyse.data.fraisLivraison,
            minimum_commande: analyse.data.minimumCommande,
            rayon_livraison_km: analyse.data.rayonKm,
            modalites_remise: analyse.data.modalitesRemise || null,
          }
        : {}),
    })
    .eq("restaurant_id", restaurantId)
    // « À emporter » règle d'un coup la caisse et les commandes en ligne à retirer (R8.2).
    .in("mode", mode === "emporter" ? ["emporter", "click_collect"] : [mode]);
  if (error) {
    return erreurSimple(
      "ACCES_REFUSE",
      messagePremium(error.message, "Enregistrement impossible. Réessayez."),
      valeurs,
    );
  }
  revalidatePath(`/app/${restaurant.slug}/parametres`);
  return { ok: true, message: "Mode de commande enregistré." };
}

// -----------------------------------------------------------------------------
// Tables et chevalets (R13, Premium)
// -----------------------------------------------------------------------------
export async function ajouterTable(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["nom", "places", "zone"]);
  const analyse = schemaTable.safeParse({
    nom: formData.get("nom") ?? "",
    places: formData.get("places") ?? "",
    zone: formData.get("zone") ?? "",
  });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase.from("tables_restaurant").insert({
    restaurant_id: restaurantId,
    nom: analyse.data.nom,
    places: analyse.data.places,
    zone: analyse.data.zone || null,
  });
  if (error) {
    const message =
      error.code === "23505"
        ? "Une table porte déjà ce nom."
        : messagePremium(error.message, "Ajout impossible. Réessayez.");
    return erreurSimple("DONNEES_INVALIDES", message, valeurs);
  }
  revalidatePath(`/app/${restaurant.slug}/tables`);
  return { ok: true, message: `Table « ${analyse.data.nom} » ajoutée.` };
}

export async function basculerTable(
  restaurantId: string,
  tableId: string,
  actif: boolean,
): Promise<void> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase
    .from("tables_restaurant")
    .update({ actif })
    .eq("id", tableId)
    .eq("restaurant_id", restaurantId);
  revalidatePath(`/app/${restaurant.slug}/tables`);
}

export async function supprimerTable(restaurantId: string, tableId: string): Promise<void> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase
    .from("tables_restaurant")
    .delete()
    .eq("id", tableId)
    .eq("restaurant_id", restaurantId);
  revalidatePath(`/app/${restaurant.slug}/tables`);
}

/**
 * Libère une table occupée (R13.6) : ses commandes en cours passent à « Servie ». Renvoie le
 * message d'erreur à afficher, ou null. `commandesVues` : celles montrées avant de confirmer.
 */
export async function libererTable(
  restaurantId: string,
  tableId: string,
  commandesVues: string[],
): Promise<string | null> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return "Vous n'avez pas le droit de libérer une table.";
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("liberer_table", {
    table_choisie: tableId,
    commandes_vues: commandesVues,
  });
  // Même refusée, la page se met à jour : une commande a pu arriver ou changer entre-temps.
  revalidatePath(`/app/${restaurant.slug}`, "layout");
  if (!error) return null;
  return ["22023", "P0002"].includes(error.code)
    ? error.message
    : "La table n'a pas été libérée. Vérifiez la connexion puis réessayez.";
}

export async function ajouterChevalets(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["de", "a"]);
  const analyse = schemaChevalets.safeParse({
    de: formData.get("de") ?? "",
    a: formData.get("a") ?? "",
  });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const supabase = await creerClientServeur();
  const { data: existants } = await supabase
    .from("chevalets")
    .select("numero")
    .eq("restaurant_id", restaurantId);
  const pris = new Set((existants ?? []).map((ligne) => ligne.numero as number));
  const nouveaux: { restaurant_id: string; numero: number }[] = [];
  for (let numero = analyse.data.de; numero <= analyse.data.a; numero += 1) {
    if (!pris.has(numero)) nouveaux.push({ restaurant_id: restaurantId, numero });
  }
  if (nouveaux.length === 0) {
    return erreurSimple("DONNEES_INVALIDES", "Ces chevalets existent déjà.", valeurs);
  }
  const { error } = await supabase.from("chevalets").insert(nouveaux);
  if (error) {
    return erreurSimple(
      "ACCES_REFUSE",
      messagePremium(error.message, "Ajout impossible. Réessayez."),
      valeurs,
    );
  }
  revalidatePath(`/app/${restaurant.slug}/tables`);
  return {
    ok: true,
    message: nouveaux.length === 1 ? "1 chevalet ajouté." : `${nouveaux.length} chevalets ajoutés.`,
  };
}

export async function basculerChevalet(
  restaurantId: string,
  chevaletId: string,
  actif: boolean,
): Promise<void> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase
    .from("chevalets")
    .update({ actif })
    .eq("id", chevaletId)
    .eq("restaurant_id", restaurantId);
  revalidatePath(`/app/${restaurant.slug}/tables`);
}

export async function supprimerChevalet(restaurantId: string, chevaletId: string): Promise<void> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase.from("chevalets").delete().eq("id", chevaletId).eq("restaurant_id", restaurantId);
  revalidatePath(`/app/${restaurant.slug}/tables`);
}

/** Propose (ou non) le choix de la table et du chevalet à la prise de commande sur place. */
export async function reglerChoixSalle(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const { error } = await supabase
    .from("parametres_restaurants")
    .update({
      tables_actives: formData.get("tablesActives") === "on",
      chevalets_actifs: formData.get("chevaletsActifs") === "on",
    })
    .eq("restaurant_id", restaurantId);
  if (error) return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Réessayez.");
  revalidatePath(`/app/${restaurant.slug}/tables`);
  return { ok: true, message: "Réglage enregistré." };
}

/** Libère la table dès que sa commande est entièrement payée (R13.7), si le restaurant le veut. */
export async function reglerLiberationAuto(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const restaurant = await restaurantModifiable(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const { error } = await supabase
    .from("parametres_restaurants")
    .update({ liberation_auto_tables: formData.get("liberationAuto") === "on" })
    .eq("restaurant_id", restaurantId);
  if (error) return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Réessayez.");
  revalidatePath(`/app/${restaurant.slug}/parametres`);
  return { ok: true, message: "Réglage enregistré." };
}

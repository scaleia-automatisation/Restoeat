"use server";

import { revalidatePath } from "next/cache";
import { schemaAnnulation, schemaNouvelleCommande, type NouvelleCommande } from "@restoeat/shared";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";
import { versInstant } from "@/lib/dates";
import {
  erreurSimple,
  erreurValidation,
  valeursSaisies,
  type EtatFormulaire,
} from "@/lib/formulaire";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { restaurantParId } from "@/modules/restaurants/requetes";
import type { StatutCommande } from "./requetes";

export type ResultatValidation =
  { ok: true; id: string; numero: number } | { ok: false; message: string };

/** Messages écrits pour l'équipe par la base (codes 22023, 42501, P0002) : affichés tels quels. */
function messageBase(erreur: { code?: string; message: string }, defaut: string): string {
  return erreur.code && ["22023", "42501", "P0002"].includes(erreur.code) ? erreur.message : defaut;
}

/**
 * Valide une commande (R8.5, R8.7). Le serveur recalcule les prix et vérifie tout ;
 * la même clé renvoyée deux fois rend la même commande.
 */
export async function validerCommande(
  restaurantId: string,
  saisie: NouvelleCommande,
): Promise<ResultatValidation> {
  const analyse = schemaNouvelleCommande.safeParse(saisie);
  if (!analyse.success) {
    return { ok: false, message: analyse.error.issues[0]?.message ?? "Commande invalide." };
  }
  const utilisateur = await obtenirUtilisateur();
  const restaurant = utilisateur ? await restaurantParId(restaurantId) : null;
  if (!restaurant) return { ok: false, message: "Session expirée. Reconnectez-vous." };
  const commande = analyse.data;
  let programmeePour: string | null = null;
  if (commande.programmeePour) {
    programmeePour = versInstant(commande.programmeePour, restaurant.fuseauHoraire);
    if (!programmeePour) return { ok: false, message: "Date et heure invalides." };
  }
  const client = commande.client;
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("creer_commande", {
    restaurant: restaurantId,
    contenu: {
      cle: commande.cle,
      mode: commande.mode,
      programmee_pour: programmeePour,
      table_id: commande.tableId,
      chevalet_id: commande.chevaletId,
      client:
        client.prenom || client.nom || client.telephone
          ? { prenom: client.prenom, nom: client.nom, telephone: client.telephone }
          : null,
      instructions: commande.instructions,
      lignes: commande.lignes.map((ligne) => ({
        produit_id: ligne.produitId,
        variante_id: ligne.varianteId,
        quantite: ligne.quantite,
        instructions: ligne.instructions,
        options: ligne.options.map((option) => ({
          choix_id: option.choixId,
          quantite: option.quantite,
        })),
      })),
    },
  });
  const cree = (Array.isArray(data) ? data[0] : data) as { id: string; numero: number } | undefined;
  if (error || !cree) {
    return {
      ok: false,
      message: messageBase(
        error ?? { message: "" },
        "Commande non enregistrée. Vérifiez la connexion puis réessayez.",
      ),
    };
  }
  revalidatePath(`/app/${restaurant.slug}`, "layout");
  return { ok: true, id: cree.id, numero: cree.numero };
}

export async function changerStatutCommande(
  restaurantId: string,
  commandeId: string,
  statut: StatutCommande,
): Promise<void> {
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return;
  const supabase = await creerClientServeur();
  await supabase.rpc("changer_statut_commande", { commande: commandeId, nouveau: statut });
  revalidatePath(`/app/${restaurant.slug}`, "layout");
}

export async function annulerCommande(
  restaurantId: string,
  commandeId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["motif"]);
  const analyse = schemaAnnulation.safeParse({ motif: formData.get("motif") ?? "" });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const restaurant = await restaurantParId(restaurantId);
  if (!restaurant) return erreurSimple("ACCES_REFUSE", "Session expirée.", valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("annuler_commande", {
    commande: commandeId,
    motif: analyse.data.motif,
  });
  if (error) {
    return erreurSimple(
      "ACCES_REFUSE",
      messageBase(error, "Annulation impossible. Réessayez."),
      valeurs,
    );
  }
  revalidatePath(`/app/${restaurant.slug}`, "layout");
  return { ok: true, message: "Commande annulée." };
}

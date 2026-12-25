"use server";

import { revalidatePath } from "next/cache";
import {
  choixRemisePourBase,
  numeroCommande,
  schemaAnnulation,
  schemaNouvelleCommande,
  type NouvelleCommande,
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
import { moyensActifs } from "@/modules/caisse/requetes";
import { caisseAOuvrir } from "@/modules/caisses/requetes";
import { mesPermissions, restaurantParId } from "@/modules/restaurants/requetes";
import type { StatutCommande } from "./requetes";

export type ResultatValidation =
  { ok: true; id: string; numero: string } | { ok: false; message: string };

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
      code_promo: commande.codePromo || null,
      remise: commande.remise ? choixRemisePourBase(commande.remise) : null,
      carte_fidelite: commande.carteFidelite || null,
      utiliser_points: commande.utiliserPoints,
      livraison:
        commande.mode === "livraison" && commande.livraison
          ? {
              adresse: commande.livraison.adresse,
              indications: commande.livraison.indications,
              quartier_id: commande.livraison.quartierId,
            }
          : null,
      heure_souhaitee: commande.mode === "sur_place" ? null : commande.heureSouhaitee,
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
  const { data: affiche } = await supabase
    .from("commandes")
    .select("numero_affiche")
    .eq("id", cree.id)
    .maybeSingle();
  const numero = numeroCommande({ ...cree, numero_affiche: affiche?.numero_affiche });
  return { ok: true, id: cree.id, numero };
}

export type ResultatEncaissementDirect =
  | { ok: false; message: string }
  | { ok: true; id: string; numero: string; rendu: number; nonPayee: string | null };

/**
 * « Encaisser la commande » depuis le panier (R9.18) : la commande est validée puis payée en entier.
 * Tout ce qui empêcherait le paiement est vérifié avant de valider. S'il échoue quand même, la
 * commande reste validée et « non payée », et la raison est rendue dans `nonPayee`.
 */
export async function validerEtEncaisser(
  restaurantId: string,
  saisie: NouvelleCommande,
  paiement: { moyenId: string; recu: number },
): Promise<ResultatEncaissementDirect> {
  const { moyenId, recu } = paiement;
  if (!Number.isSafeInteger(recu) || recu <= 0 || recu > 1_000_000_000) {
    return { ok: false, message: "Montant invalide." };
  }
  const [permissions, moyens, caisseFermee] = await Promise.all([
    mesPermissions(restaurantId),
    moyensActifs(restaurantId),
    caisseAOuvrir(restaurantId),
  ]);
  if (!permissions.includes("encaissements.enregistrer")) {
    return { ok: false, message: "Vous n'avez pas le droit d'encaisser." };
  }
  if (!moyens.some((moyen) => moyen.id === moyenId)) {
    return { ok: false, message: "Moyen de paiement indisponible." };
  }
  if (caisseFermee) return { ok: false, message: "Ouvrez votre caisse avant d'encaisser." };

  const commande = await validerCommande(restaurantId, saisie);
  if (!commande.ok) return commande;
  const supabase = await creerClientServeur();
  // Clé tirée de celle de la commande : un renvoi après une coupure n'encaisse qu'une fois.
  const { data: encaissement, error } = await supabase.rpc("enregistrer_encaissement", {
    commande: commande.id,
    moyen: moyenId,
    montant: recu,
    cle: `${saisie.cle}-paiement`,
  });
  const base = { ok: true, id: commande.id, numero: commande.numero } as const;
  if (error) {
    return {
      ...base,
      rendu: 0,
      nonPayee: messageBase(error, "Encaissement non enregistré. Vérifiez la connexion."),
    };
  }
  const [{ data: ligne }, { data: solde }] = await Promise.all([
    supabase.from("encaissements").select("rendu").eq("id", encaissement).maybeSingle(),
    supabase.from("commandes").select("statut_paiement").eq("id", commande.id).maybeSingle(),
  ]);
  return {
    ...base,
    rendu: ligne?.rendu ?? 0,
    // Prix changé au catalogue entre-temps : la somme reçue ne couvre plus le total.
    nonPayee:
      solde?.statut_paiement === "partiellement_payee" ? "Il reste une somme à payer." : null,
  };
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

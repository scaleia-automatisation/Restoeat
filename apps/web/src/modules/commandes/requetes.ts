import "server-only";
import type { ChoixDisponible, EtapeDisponible } from "@restoeat/shared";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { STATUTS_TERMINES } from "@/modules/commandes/statuts";
import { fonctionnalitesRestaurant } from "@/modules/abonnements/requetes";
import { etatCarte } from "@/modules/disponibilites/requetes";
import type { QuartierLivre } from "@/modules/lieux/quartiers";
import { quartiersRestaurant } from "@/modules/lieux/requetes";
import { urlImage } from "@/modules/catalogue/requetes";
import type { ModeCommande } from "@/modules/salle/requetes";
import { trierTables } from "@/modules/salle/tri";

export type { ModeCommande };

export const LIBELLES_MODES: Record<ModeCommande, string> = {
  sur_place: "Sur place",
  emporter: "À emporter",
  click_collect: "À emporter",
  livraison: "Livraison",
};

export type StatutCommande =
  "en_attente" | "nouvelle" | "en_preparation" | "prete" | "servie" | "recuperee" | "annulee";

export const LIBELLES_STATUTS: Record<StatutCommande, string> = {
  en_attente: "En attente",
  nouvelle: "Nouvelle",
  en_preparation: "En préparation",
  prete: "Prête",
  servie: "Servie",
  recuperee: "Récupérée",
  annulee: "Annulée",
};

export type StatutPaiement = "non_payee" | "partiellement_payee" | "payee" | "remboursee";

export const LIBELLES_PAIEMENTS: Record<StatutPaiement, string> = {
  non_payee: "Non payée",
  partiellement_payee: "Partiellement payée",
  payee: "Payée",
  remboursee: "Remboursée",
};

export interface EtapeCaisse extends Omit<EtapeDisponible, "choix"> {
  /** L'image est celle de l'article, sinon celle du produit du menu. */
  choix: (ChoixDisponible & { disponible: boolean; image: string | null })[];
}

export interface CategorieCaisse {
  id: string;
  nom: string;
  image: string | null;
  /** Fermée en ce moment par ses horaires (R6.7). */
  fermee: boolean;
}

export interface ProduitCaisse {
  id: string;
  nom: string;
  /** Ce que contient le produit, montré sous son nom avant les étapes. */
  composition: string | null;
  prix: number;
  categorieId: string | null;
  disponible: boolean;
  image: string | null;
  variantes: { id: string; nom: string; prix: number; disponible: boolean }[];
  etapes: EtapeCaisse[];
}

/** Tout ce qu'il faut à l'écran de prise de commande, disponibilités comprises. */
export async function carteCaisse(restaurantId: string) {
  const supabase = await creerClientServeur();
  const [
    { data: categories },
    { data: produits },
    { data: indisponibles },
    { data: modes },
    { data: parametres },
    { data: tables },
    { data: chevalets },
    fonctionnalites,
    etat,
    quartiers,
  ] = await Promise.all([
    supabase
      .from("categories")
      .select("id, nom, image_chemin")
      .eq("restaurant_id", restaurantId)
      .order("position")
      .order("nom"),
    supabase
      .from("produits")
      .select(
        "id, nom, composition, prix, categorie_id, image_chemin, position, variantes_produits(id, nom, prix, actif, position), etapes_composition(id, titre, obligatoire, choix_min, choix_max, position, choix_composition(id, nom, prix_supplement, quantite_max, quantite_incluse, prix_quantite_sup, seuil_supplement, actif, position, ingredients(image_chemin), produits(image_chemin)))",
      )
      .eq("restaurant_id", restaurantId)
      .eq("actif", true)
      .is("archive_le", null)
      .order("position")
      .order("nom"),
    supabase.rpc("elements_indisponibles", { restaurant: restaurantId }),
    supabase
      .from("modes_commande")
      .select("mode")
      .eq("restaurant_id", restaurantId)
      .eq("actif", true),
    supabase
      .from("parametres_restaurants")
      .select(
        "tables_actives, chevalets_actifs, commandes_programmees_actives, delai_max_programmation_jours",
      )
      .eq("restaurant_id", restaurantId)
      .maybeSingle(),
    supabase
      .from("tables_restaurant")
      .select("id, nom")
      .eq("restaurant_id", restaurantId)
      .eq("actif", true)
      .order("nom"),
    supabase
      .from("chevalets")
      .select("id, numero")
      .eq("restaurant_id", restaurantId)
      .eq("actif", true)
      .order("numero"),
    fonctionnalitesRestaurant(restaurantId),
    etatCarte(restaurantId),
    quartiersRestaurant(restaurantId),
  ]);
  const horsVente = new Set(
    ((indisponibles ?? []) as { cible_id: string }[]).map((element) => element.cible_id),
  );
  const salle =
    fonctionnalites.find((fonctionnalite) => fonctionnalite.code === "tables_chevalets")?.active ??
    false;
  const ordreModes: ModeCommande[] = ["sur_place", "emporter", "click_collect", "livraison"];
  const parPosition = <T extends { position: number }>(a: T, b: T) => a.position - b.position;

  return {
    categories: (categories ?? []).map((categorie): CategorieCaisse => ({
      id: categorie.id,
      nom: categorie.nom,
      image: urlImage(categorie.image_chemin),
      fermee: etat.categoriesFermees.has(categorie.id),
    })),
    changementDans: etat.changementDans,
    produits: (produits ?? []).map((produit): ProduitCaisse => ({
      id: produit.id,
      nom: produit.nom,
      composition: produit.composition,
      prix: produit.prix,
      categorieId: produit.categorie_id,
      disponible: !horsVente.has(produit.id),
      image: urlImage(produit.image_chemin),
      variantes: (
        produit.variantes_produits as {
          id: string;
          nom: string;
          prix: number;
          actif: boolean;
          position: number;
        }[]
      )
        .filter((variante) => variante.actif)
        .sort(parPosition)
        .map((variante) => ({
          id: variante.id,
          nom: variante.nom,
          prix: variante.prix,
          disponible: !horsVente.has(variante.id),
        })),
      etapes: (
        produit.etapes_composition as unknown as {
          id: string;
          titre: string;
          obligatoire: boolean;
          choix_min: number;
          choix_max: number | null;
          position: number;
          choix_composition: {
            id: string;
            nom: string;
            prix_supplement: number;
            quantite_max: number;
            quantite_incluse: number;
            prix_quantite_sup: number | null;
            seuil_supplement: number | null;
            ingredients: { image_chemin: string | null } | null;
            produits: { image_chemin: string | null } | null;
            actif: boolean;
            position: number;
          }[];
        }[]
      )
        .sort(parPosition)
        .map((etape) => ({
          id: etape.id,
          titre: etape.titre,
          obligatoire: etape.obligatoire,
          choixMin: etape.choix_min,
          choixMax: etape.choix_max,
          choix: etape.choix_composition
            .filter((choix) => choix.actif)
            .sort(parPosition)
            .map((choix) => ({
              id: choix.id,
              nom: choix.nom,
              prixSupplement: choix.prix_supplement,
              quantiteMax: choix.quantite_max,
              quantiteIncluse: choix.quantite_incluse,
              prixQuantiteSup: choix.prix_quantite_sup,
              seuilSupplement: choix.seuil_supplement,
              image: urlImage(
                choix.ingredients?.image_chemin ?? choix.produits?.image_chemin ?? null,
              ),
              actif: true,
              disponible: !horsVente.has(choix.id),
            })),
        })),
    })),
    modes: ((modes ?? []) as { mode: ModeCommande }[])
      .map((ligne) => ligne.mode)
      // « À emporter » une seule fois, même si les deux modes de la base sont actifs.
      .filter((mode, _, tous) => mode !== "click_collect" || !tous.includes("emporter"))
      .sort((a, b) => ordreModes.indexOf(a) - ordreModes.indexOf(b)),
    tables:
      salle && parametres?.tables_actives
        ? trierTables((tables ?? []) as { id: string; nom: string }[])
        : [],
    chevalets:
      salle && parametres?.chevalets_actifs
        ? ((chevalets ?? []) as { id: string; numero: number }[])
        : [],
    quartiers: quartiers.filter((quartier): quartier is QuartierLivre => quartier.prix !== null),
    programmation: parametres?.commandes_programmees_actives ?? false,
    joursMax: (parametres?.delai_max_programmation_jours as number | undefined) ?? 7,
  };
}

export interface ResumeCommande {
  id: string;
  numero: string;
  mode: ModeCommande;
  statut: StatutCommande;
  statutPaiement: StatutPaiement;
  /** Ce que le client paie, remise déduite. */
  total: number;
  prenomClient: string | null;
  emplacement: string | null;
  /** Heure programmée, ou heure de retrait ou de livraison demandée (R8.11). */
  programmeePour: string | null;
  creeLe: string;
  /** Prise avant le changement de journée, et pas encore terminée. */
  jourPasse: boolean;
}

/**
 * Commandes du jour, commandes programmées en attente, et commandes de moins de 3 heures pas encore
 * terminées : à minuit, une commande en cuisine ne disparaît pas de la liste. Récentes d'abord.
 */
export async function commandesDuJour(restaurantId: string): Promise<{
  jour: string | null;
  commandes: ResumeCommande[];
}> {
  const supabase = await creerClientServeur();
  const { data: jour } = await supabase.rpc("jour_service", { restaurant: restaurantId });
  if (!jour) return { jour: null, commandes: [] };
  const enCours = `statut.not.in.(${STATUTS_TERMINES.join(",")})`;
  const recente = new Date(Date.now() - 3 * 3_600_000).toISOString();
  const { data } = await supabase
    .from("commandes")
    .select(
      "id, numero:numero_affiche, jour_service, mode, statut, statut_paiement, total, remise, prenom_client, emplacement, programmee_pour, heure_souhaitee, cree_le",
    )
    .eq("restaurant_id", restaurantId)
    // Une commande prise un autre jour pour plus tard reste visible tant qu'elle n'est pas terminée.
    .or(
      `jour_service.eq.${jour},and(programmee_pour.not.is.null,${enCours}),and(cree_le.gt.${recente},${enCours})`,
    )
    .order("cree_le", { ascending: false });
  return {
    jour: jour as string,
    commandes: (data ?? []).map((ligne) => ({
      id: ligne.id,
      numero: ligne.numero,
      mode: ligne.mode,
      statut: ligne.statut,
      statutPaiement: ligne.statut_paiement,
      total: ligne.total - ligne.remise,
      prenomClient: ligne.prenom_client,
      emplacement: ligne.emplacement,
      programmeePour: ligne.programmee_pour ?? ligne.heure_souhaitee,
      creeLe: ligne.cree_le,
      jourPasse: ligne.jour_service < (jour as string),
    })),
  };
}

/** Fiche complète d'une commande (R8.8). */
export async function ficheCommande(restaurantId: string, commandeId: string) {
  const supabase = await creerClientServeur();
  const [{ data: commande }, { data: lignes }, { data: historique }, { data: points }] =
    await Promise.all([
      supabase
        .from("commandes")
        .select(
          "id, numero:numero_affiche, jour_service, mode, origine, paiement_prevu, statut, statut_paiement, prenom_client, nom_client, telephone_client, emplacement, adresse_livraison, indications_livraison, frais_livraison, total, total_tva, remise, code_promo, code_promo_pourcentage, remise_points, points_utilises, carte_fidelite, montant_paye, montant_rembourse, corrigee, temps_estime_minutes, instructions, programmee_pour, heure_souhaitee, cree_le, prete_le, terminee_le, annulee_le, motif_annulation",
        )
        .eq("restaurant_id", restaurantId)
        .eq("id", commandeId)
        .maybeSingle(),
      supabase
        .from("lignes_commande")
        .select(
          "id, nom_produit, nom_variante, prix_unitaire, tva_pdm, quantite, instructions, statut, position, options_lignes_commande(id, etape_titre, nom_choix, prix_supplement, quantite, montant)",
        )
        .eq("commande_id", commandeId)
        .order("position"),
      supabase
        .from("historique_commandes")
        .select("id, evenement, ancien, nouveau, le, utilisateurs(prenom)")
        .eq("commande_id", commandeId)
        .order("le"),
      supabase.rpc("points_commande", { commande: commandeId }),
    ]);
  if (!commande) return null;
  return {
    id: commande.id as string,
    numero: commande.numero as string,
    mode: commande.mode as ModeCommande,
    origine: commande.origine as "caisse" | "marketplace" | "qr_code" | "borne",
    /** Borne : comment le client compte payer au comptoir (R17.23). */
    paiementPrevu: commande.paiement_prevu as "comptoir" | "carte" | null,
    statut: commande.statut as StatutCommande,
    statutPaiement: commande.statut_paiement as StatutPaiement,
    client: {
      prenom: commande.prenom_client as string | null,
      nom: commande.nom_client as string | null,
      telephone: commande.telephone_client as string | null,
    },
    emplacement: commande.emplacement as string | null,
    livraison: commande.adresse_livraison
      ? {
          adresse: commande.adresse_livraison as string,
          indications: commande.indications_livraison as string | null,
          frais: commande.frais_livraison as number,
        }
      : null,
    total: commande.total as number,
    totalTva: commande.total_tva as number,
    montantPaye: commande.montant_paye as number,
    montantRembourse: commande.montant_rembourse as number,
    remise: commande.remise as number,
    codePromo: commande.code_promo as string | null,
    codePromoPourcentage: commande.code_promo_pourcentage as number | null,
    remisePoints: commande.remise_points as number,
    pointsUtilises: commande.points_utilises as number,
    carteFidelite: commande.carte_fidelite as string | null,
    /** Solde du client et points de cette commande (R16.7) ; `null` sans client reconnu. */
    points: points as { solde: number; gagnes: number } | null,
    corrigee: commande.corrigee as boolean,
    tempsEstime: commande.temps_estime_minutes as number | null,
    instructions: commande.instructions as string | null,
    programmeePour: (commande.programmee_pour ?? commande.heure_souhaitee) as string | null,
    creeLe: commande.cree_le as string,
    preteLe: commande.prete_le as string | null,
    termineeLe: commande.terminee_le as string | null,
    motifAnnulation: commande.motif_annulation as string | null,
    lignes: (lignes ?? []).map((ligne) => ({
      id: ligne.id as string,
      nomProduit: ligne.nom_produit as string,
      nomVariante: ligne.nom_variante as string | null,
      prixUnitaire: ligne.prix_unitaire as number,
      quantite: ligne.quantite as number,
      instructions: ligne.instructions as string | null,
      options: (
        ligne.options_lignes_commande as {
          id: string;
          etape_titre: string;
          nom_choix: string;
          prix_supplement: number;
          quantite: number;
          montant: number | null;
        }[]
      ).map((option) => ({
        id: option.id,
        etape: option.etape_titre,
        nom: option.nom_choix,
        // Les commandes d'avant les prix par ligne n'ont pas de montant enregistré.
        montant: option.montant ?? option.prix_supplement * option.quantite,
        quantite: option.quantite,
      })),
    })),
    historique: (historique ?? []).map((evenement) => ({
      id: evenement.id as string,
      evenement: evenement.evenement as string,
      ancien: evenement.ancien as string | null,
      nouveau: evenement.nouveau as string | null,
      le: evenement.le as string,
      par: (evenement.utilisateurs as unknown as { prenom: string | null } | null)?.prenom ?? null,
    })),
  };
}

export async function resumeJournee(restaurantId: string) {
  const supabase = await creerClientServeur();
  const { data } = await supabase.rpc("resume_journee", { restaurant: restaurantId });
  const ligne = (Array.isArray(data) ? data[0] : data) as
    | {
        commandes: number;
        chiffre_affaires: number;
        panier_moyen: number;
        en_cours: number;
        annulees: number;
        par_mode: Record<string, number>;
      }
    | undefined;
  return ligne
    ? {
        commandes: ligne.commandes,
        chiffreAffaires: Number(ligne.chiffre_affaires),
        panierMoyen: Number(ligne.panier_moyen),
        enCours: ligne.en_cours,
        annulees: ligne.annulees,
        parMode: Object.entries(ligne.par_mode).reduce<Record<string, number>>(
          (total, [mode, nombre]) => {
            const cle = mode === "click_collect" ? "emporter" : mode;
            return { ...total, [cle]: (total[cle] ?? 0) + nombre };
          },
          {},
        ),
      }
    : null;
}

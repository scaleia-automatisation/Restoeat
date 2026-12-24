import {
  lireParametresEcran,
  type AffichageEcran,
  type OrientationEcran,
  type ParametresEcran,
  type TypeEcran,
} from "@restoeat/shared";
import type { ModeCommande } from "@/modules/salle/requetes";

/** Une tâche telle que la renvoie public.flux_ecran. */
export interface TacheEcran {
  id: string;
  commande_id: string;
  numero: number;
  mode: ModeCommande;
  emplacement: string | null;
  prenom_client: string | null;
  instructions_commande: string | null;
  commande_recue_le: string;
  produit: string;
  variante: string | null;
  instructions: string | null;
  options: { nom: string; quantite: number }[];
  quantite: number;
  quantite_prete: number;
  statut: "en_attente" | "en_preparation" | "prete";
  poste: { id: string; nom: string; couleur: string } | null;
  estimee_le: string | null;
}

/** Commande vue par l'écran comptoir ou l'écran public (jamais de nom, téléphone ni montant). */
export interface CommandeAffichee {
  id: string;
  numero: number;
  prenom: string | null;
  statut: "nouvelle" | "en_preparation" | "prete";
  mode: ModeCommande;
  emplacement: string | null;
  /** Heure d'enregistrement, quand la base la donne (jamais sur l'écran public). */
  recue_le?: string | null;
  prete_le: string | null;
  estimee_le: string | null;
}

/** Contenu d'une commande ouverte depuis l'écran comptoir (public.contenu_commande_ecran). */
export interface ContenuCommande {
  id: string;
  recue_le: string;
  programmee_pour: string | null;
  fuseau: string;
  instructions: string | null;
  lignes: {
    id: string;
    quantite: number;
    produit: string;
    variante: string | null;
    instructions: string | null;
    statut: "en_attente" | "en_preparation" | "prete";
    options: { etape: string; nom: string; quantite: number }[];
  }[];
}

export interface FluxEcran {
  ecran: {
    id: string;
    restaurant_id: string;
    nom: string;
    type: TypeEcran;
    affichage: AffichageEcran;
    orientation: OrientationEcran;
    parametres: ParametresEcran;
  };
  restaurant: { nom: string; logo_chemin: string | null; couleur: string | null };
  rush_jusqu_au: string | null;
  appareil: boolean;
  bloque: string | null;
  maintenant: string;
  taches: TacheEcran[];
  commandes: CommandeAffichee[];
}

/** Normalise la réponse de la base (paramètres validés, valeurs par défaut). */
export function lireFlux(brut: unknown): FluxEcran {
  const flux = brut as FluxEcran;
  return {
    ...flux,
    ecran: { ...flux.ecran, parametres: lireParametresEcran(flux.ecran.parametres) },
    restaurant: flux.restaurant ?? { nom: "", logo_chemin: null, couleur: null },
    rush_jusqu_au: flux.rush_jusqu_au ?? null,
    taches: flux.taches ?? [],
    commandes: flux.commandes ?? [],
  };
}

export interface CommandeEcran {
  id: string;
  numero: number;
  mode: TacheEcran["mode"];
  emplacement: string | null;
  prenomClient: string | null;
  instructions: string | null;
  recueLe: string;
  taches: TacheEcran[];
}

/** Regroupe les tâches par commande, dans l'ordre d'arrivée (R11.8). */
export function grouperParCommande(taches: TacheEcran[]): CommandeEcran[] {
  const commandes = new Map<string, CommandeEcran>();
  for (const tache of taches) {
    let commande = commandes.get(tache.commande_id);
    if (!commande) {
      commande = {
        id: tache.commande_id,
        numero: tache.numero,
        mode: tache.mode,
        emplacement: tache.emplacement,
        prenomClient: tache.prenom_client,
        instructions: tache.instructions_commande,
        recueLe: tache.commande_recue_le,
        taches: [],
      };
      commandes.set(tache.commande_id, commande);
    }
    commande.taches.push(tache);
  }
  return [...commandes.values()];
}

/** Minutes écoulées depuis la réception, jamais négatives (horloges décalées). */
export function minutesEcoulees(depuis: string, maintenant: number): number {
  return Math.max(0, Math.floor((maintenant - new Date(depuis).getTime()) / 60_000));
}

export const LIBELLES_MODE_ECRAN: Record<ModeCommande, string> = {
  sur_place: "Sur place",
  emporter: "À emporter",
  click_collect: "Click & collect",
  livraison: "Livraison",
};

/** Regroupe les choix d'un produit par étape : « Suppléments : 2 × Fromage, Œuf ». */
export function optionsParEtape(options: ContenuCommande["lignes"][number]["options"]) {
  const etapes = new Map<string, string[]>();
  for (const { etape, nom, quantite } of options) {
    const choix = etapes.get(etape) ?? [];
    choix.push(quantite > 1 ? `${quantite} × ${nom}` : nom);
    etapes.set(etape, choix);
  }
  return [...etapes].map(([etape, choix]) => ({ etape, choix: choix.join(", ") }));
}

/** Minutes restantes avant l'heure estimée (null sans estimation, 0 si dépassée). */
export function minutesRestantes(estimeeLe: string | null, maintenant: number): number | null {
  if (!estimeeLe) return null;
  return Math.max(0, Math.ceil((new Date(estimeeLe).getTime() - maintenant) / 60_000));
}

/** Sépare l'écran public en deux colonnes (R12.1). */
export function colonnesPubliques(commandes: CommandeAffichee[]) {
  return {
    enPreparation: commandes.filter((commande) => commande.statut !== "prete"),
    pretes: commandes
      .filter((commande) => commande.statut === "prete")
      .sort((a, b) => (b.prete_le ?? "").localeCompare(a.prete_le ?? "")),
  };
}

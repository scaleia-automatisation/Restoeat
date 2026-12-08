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
  appareil: boolean;
  bloque: string | null;
  maintenant: string;
  taches: TacheEcran[];
}

/** Normalise la réponse de la base (paramètres validés, valeurs par défaut). */
export function lireFlux(brut: unknown): FluxEcran {
  const flux = brut as FluxEcran;
  return {
    ...flux,
    ecran: { ...flux.ecran, parametres: lireParametresEcran(flux.ecran.parametres) },
    taches: flux.taches ?? [],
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

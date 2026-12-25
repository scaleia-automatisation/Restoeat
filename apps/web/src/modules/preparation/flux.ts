import {
  avecNumeroAffiche,
  lireParametresEcran,
  type AffichageEcran,
  type NumeroDeCommande,
  type OrientationEcran,
  type ParametresEcran,
  type TypeEcran,
} from "@restoeat/shared";
import { formaterHeure } from "@/lib/dates";
import type { ModeCommande } from "@/modules/salle/requetes";

export type StatutPaiementEcran = "non_payee" | "partiellement_payee" | "payee" | "remboursee";
export type OrigineCommandeEcran = "caisse" | "marketplace" | "qr_code";

/** Une tâche telle que la renvoie public.flux_ecran. */
export interface TacheEcran {
  id: string;
  commande_id: string;
  numero: string;
  mode: ModeCommande;
  emplacement: string | null;
  prenom_client: string | null;
  instructions_commande: string | null;
  commande_recue_le: string;
  statut_paiement: StatutPaiementEcran;
  origine: OrigineCommandeEcran;
  /** Heure de livraison ou de retrait demandée ; nulle si « dès que possible » ou sur place. */
  heure_prevue: string | null;
  produit: string;
  variante: string | null;
  instructions: string | null;
  /** Dans l'ordre reçu. « a_preparer » : ce choix a envoyé la tâche à ce poste (R11.27). */
  options: { etape: string; nom: string; quantite: number; a_preparer?: boolean }[];
  quantite: number;
  quantite_prete: number;
  statut: "en_attente" | "en_preparation" | "prete";
  poste: { id: string; nom: string; couleur: string } | null;
  estimee_le: string | null;
}

/** Commande vue par l'écran comptoir ou l'écran public (jamais de nom, téléphone ni montant). */
export interface CommandeAffichee {
  id: string;
  numero: string;
  prenom: string | null;
  statut: "nouvelle" | "en_preparation" | "prete";
  mode: ModeCommande;
  emplacement: string | null;
  /** Heure d'enregistrement (absente de l'écran public). */
  recue_le: string | null;
  /** Heure et adresse demandées par le client (absentes de l'écran public). */
  heure_prevue: string | null;
  adresse_livraison: string | null;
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
  restaurant: { nom: string; logo_chemin: string | null; couleur: string | null; fuseau: string };
  rush_jusqu_au: string | null;
  appareil: boolean;
  bloque: string | null;
  /** Le compte ouvert a le droit d'annuler une commande (jamais un appareil appairé). */
  peut_supprimer: boolean;
  maintenant: string;
  taches: TacheEcran[];
  commandes: CommandeAffichee[];
}

/** Normalise la réponse de la base (paramètres validés, valeurs par défaut). */
export function lireFlux(brut: unknown): FluxEcran {
  const flux = brut as Omit<FluxEcran, "taches" | "commandes"> & {
    taches?: (Omit<TacheEcran, "numero"> & NumeroDeCommande)[];
    commandes?: (Omit<CommandeAffichee, "numero"> & NumeroDeCommande)[];
  };
  return {
    ...flux,
    ecran: { ...flux.ecran, parametres: lireParametresEcran(flux.ecran.parametres) },
    restaurant: flux.restaurant ?? { nom: "", logo_chemin: null, couleur: null, fuseau: "UTC" },
    rush_jusqu_au: flux.rush_jusqu_au ?? null,
    peut_supprimer: flux.peut_supprimer ?? false,
    taches: (flux.taches ?? []).map(avecNumeroAffiche<TacheEcran>),
    commandes: (flux.commandes ?? []).map(avecNumeroAffiche<CommandeAffichee>),
  };
}

export interface CommandeEcran {
  id: string;
  numero: string;
  mode: TacheEcran["mode"];
  emplacement: string | null;
  prenomClient: string | null;
  instructions: string | null;
  recueLe: string;
  statutPaiement: StatutPaiementEcran;
  origine: OrigineCommandeEcran;
  heurePrevue: string | null;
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
        statutPaiement: tache.statut_paiement,
        origine: tache.origine,
        heurePrevue: tache.heure_prevue,
        taches: [],
      };
      commandes.set(tache.commande_id, commande);
    }
    commande.taches.push(tache);
  }
  return [...commandes.values()];
}

/** Grand écran : 2 rangées de 4 commandes par page. */
export const COMMANDES_PAR_PAGE = 8;

/** Une page de l'écran. La page demandée est ramenée à la dernière quand des commandes partent. */
export function pageEcran<T>(elements: T[], demandee: number, taille = COMMANDES_PAR_PAGE) {
  const pages = Math.max(1, Math.ceil(elements.length / taille));
  const page = Math.min(Math.max(0, demandee), pages - 1);
  const debut = page * taille;
  return {
    page,
    pages,
    visibles: elements.slice(debut, debut + taille),
    avant: debut,
    apres: Math.max(0, elements.length - debut - taille),
  };
}

/** Minutes écoulées depuis la réception, jamais négatives (horloges décalées). */
export function minutesEcoulees(depuis: string, maintenant: number): number {
  return Math.max(0, Math.floor((maintenant - new Date(depuis).getTime()) / 60_000));
}

/** Temps passé depuis l'enregistrement de la commande, au plus court : « 0 MN », « 12 MN », « 4h31 ». */
export function libelleEcoule(depuis: string, maintenant: number): string {
  const minutes = minutesEcoulees(depuis, maintenant);
  if (minutes < 60) return `${minutes} MN`;
  return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}`;
}

/** Un seul nom pour l'équipe : une commande à retirer est « À emporter », en ligne ou non. */
export const LIBELLES_MODE_ECRAN: Record<ModeCommande, string> = {
  sur_place: "Sur place",
  emporter: "À emporter",
  click_collect: "À emporter",
  livraison: "Livraison",
};

/** « Livraison à 19:30 », « Retrait à 19:30 », avec la date si ce n'est pas aujourd'hui. */
export function libelleHeurePrevue(
  mode: ModeCommande,
  heure: string | null,
  fuseau: string,
  maintenant: number,
): string | null {
  if (!heure || mode === "sur_place") return null;
  const nom = mode === "livraison" ? "Livraison" : "Retrait";
  const jour = (instant: Date) =>
    instant.toLocaleDateString("fr-FR", { timeZone: fuseau, day: "2-digit", month: "2-digit" });
  const date = jour(new Date(heure));
  const autreJour = date === jour(new Date(maintenant)) ? "" : ` le ${date}`;
  return `${nom}${autreJour} à ${formaterHeure(heure, fuseau)}`;
}

/** Une ligne par étape, sans son titre : « 2 × Fromage, Œuf », dans l'ordre de clic. */
export function lignesDeChoix(options: ContenuCommande["lignes"][number]["options"]): string[] {
  const etapes = new Map<string, string[]>();
  for (const { etape, nom, quantite } of options) {
    const articles = etapes.get(etape) ?? [];
    articles.push(quantite > 1 ? `${quantite} × ${nom}` : nom);
    etapes.set(etape, articles);
  }
  return [...etapes.values()].map((articles) => articles.join(", "));
}

/** Ce que ce poste prépare dans le produit : « 2 × Frites, Mayo ». Vide s'il prépare tout le produit. */
export function choixAPreparer(options: TacheEcran["options"]): string {
  return lignesDeChoix(options.filter((option) => option.a_preparer)).join(", ");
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

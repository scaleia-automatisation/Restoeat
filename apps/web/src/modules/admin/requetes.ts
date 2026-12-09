import "server-only";
import { cache } from "react";
import { exigerSuperAdmin } from "@/lib/auth/super-admin";
import { creerClientServeur } from "@/lib/supabase/serveur";
import type { StatutRestaurant } from "@/modules/restaurants/requetes";

// Toutes ces lectures passent par la session du Super Admin : la base exige le rôle
// et la double authentification (RLS et fonctions prive.est_super_admin()).

export interface StatistiquesPlateforme {
  restaurants: number;
  actifs: number;
  paiement_en_retard: number;
  suspendus: number;
  resilies: number;
  nouveaux_30_jours: number;
  organisations: number;
  utilisateurs: number;
  acces_support_en_cours: number;
}

export async function statistiquesPlateforme(): Promise<StatistiquesPlateforme> {
  await exigerSuperAdmin();
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("admin_statistiques");
  if (error) throw new Error("Lecture des statistiques impossible");
  return data as StatistiquesPlateforme;
}

export interface LigneRestaurantAdmin {
  id: string;
  nom: string;
  slug: string;
  ville: string | null;
  pays: string;
  statut: StatutRestaurant;
  cree_le: string;
  organisations: { nom: string } | null;
}

export const STATUTS_RESTAURANT: readonly StatutRestaurant[] = [
  "actif",
  "paiement_en_retard",
  "suspendu",
  "resilie",
];

/** Échappe les caractères spéciaux d'un filtre PostgREST (virgules, parenthèses, jokers). */
function motifRecherche(recherche: string): string {
  return `%${recherche.replace(/[%_,()*\\]/g, " ").trim()}%`;
}

export async function listeRestaurants(filtres: {
  recherche?: string;
  statut?: string;
}): Promise<LigneRestaurantAdmin[]> {
  await exigerSuperAdmin();
  const supabase = await creerClientServeur();
  let requete = supabase
    .from("restaurants")
    .select("id, nom, slug, ville, pays, statut, cree_le, organisations(nom)")
    .order("cree_le", { ascending: false })
    .limit(200);
  if (filtres.recherche?.trim()) {
    const motif = motifRecherche(filtres.recherche);
    requete = requete.or(`nom.ilike.${motif},slug.ilike.${motif},ville.ilike.${motif}`);
  }
  if (filtres.statut && (STATUTS_RESTAURANT as readonly string[]).includes(filtres.statut)) {
    requete = requete.eq("statut", filtres.statut);
  }
  const { data, error } = await requete;
  if (error) throw new Error("Lecture des restaurants impossible");
  return (data ?? []) as unknown as LigneRestaurantAdmin[];
}

export interface LigneOrganisationAdmin {
  id: string;
  nom: string;
  cree_le: string;
  restaurants: { id: string; nom: string; slug: string; statut: StatutRestaurant }[];
}

export async function listeOrganisations(): Promise<LigneOrganisationAdmin[]> {
  await exigerSuperAdmin();
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("organisations")
    .select("id, nom, cree_le, restaurants(id, nom, slug, statut)")
    .order("cree_le", { ascending: false })
    .limit(200);
  if (error) throw new Error("Lecture des organisations impossible");
  return (data ?? []) as unknown as LigneOrganisationAdmin[];
}

export interface LigneUtilisateurAdmin {
  id: string;
  email: string | null;
  prenom: string;
  nom: string;
  identifiant: string | null;
  type: "personnel" | "client" | "appareil";
  roles: string[];
  nombre_restaurants: number;
  cree_le: string;
  total: number;
}

export const UTILISATEURS_PAR_PAGE = 50;

export async function listeUtilisateurs(
  recherche: string,
  page: number,
): Promise<LigneUtilisateurAdmin[]> {
  await exigerSuperAdmin();
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("admin_utilisateurs", {
    recherche: recherche.trim() || null,
    limite: UTILISATEURS_PAR_PAGE,
    decalage: (Math.max(page, 1) - 1) * UTILISATEURS_PAR_PAGE,
  });
  if (error) throw new Error("Lecture des utilisateurs impossible");
  return (data ?? []) as LigneUtilisateurAdmin[];
}

export interface EntreeJournalAdmin {
  id: number;
  cree_le: string;
  action: string;
  acteur_type: string;
  acteur_id: string | null;
  restaurant_id: string | null;
  acces_support_id: string | null;
  cible_table: string | null;
  details: Record<string, unknown>;
  adresse_ip: string | null;
}

export async function journalActivite(filtres: {
  action?: string;
  restaurantId?: string;
  limite?: number;
}): Promise<EntreeJournalAdmin[]> {
  await exigerSuperAdmin();
  const supabase = await creerClientServeur();
  let requete = supabase
    .from("journaux_activite")
    .select(
      "id, cree_le, action, acteur_type, acteur_id, restaurant_id, acces_support_id, cible_table, details, adresse_ip",
    )
    .order("cree_le", { ascending: false })
    .limit(filtres.limite ?? 200);
  if (filtres.action?.trim()) requete = requete.ilike("action", motifRecherche(filtres.action));
  if (filtres.restaurantId) requete = requete.eq("restaurant_id", filtres.restaurantId);
  const { data, error } = await requete;
  if (error) throw new Error("Lecture du journal impossible");
  return (data ?? []) as EntreeJournalAdmin[];
}

export interface AccesSupportAdmin {
  id: string;
  motif: string;
  mode: "lecture" | "intervention";
  debut: string;
  fin: string;
  revoque_le: string | null;
  administrateur_id: string;
}

export async function accesSupportRestaurant(restaurantId: string): Promise<AccesSupportAdmin[]> {
  await exigerSuperAdmin();
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("acces_support")
    .select("id, motif, mode, debut, fin, revoque_le, administrateur_id")
    .eq("restaurant_id", restaurantId)
    .order("debut", { ascending: false })
    .limit(20);
  if (error) throw new Error("Lecture des accès support impossible");
  return (data ?? []) as AccesSupportAdmin[];
}

export interface ParametresPlateforme {
  contact: { nom: string; email: string | null; telephone: string | null };
  delaiGraceJours: number;
}

// Lisible par tout utilisateur connecté pour les clés publiques (coordonnées du support, paiement).
export const parametresPlateforme = cache(async (): Promise<ParametresPlateforme> => {
  const supabase = await creerClientServeur();
  const { data } = await supabase.from("parametres_plateforme").select("cle, valeur");
  const valeurs = new Map((data ?? []).map((ligne) => [ligne.cle as string, ligne.valeur]));
  const contact = (valeurs.get("contact_support") ?? {}) as Partial<
    ParametresPlateforme["contact"]
  >;
  return {
    contact: {
      nom: contact.nom ?? "Eatresto",
      email: contact.email ?? null,
      telephone: contact.telephone ?? null,
    },
    delaiGraceJours: Number(valeurs.get("delai_grace_jours") ?? 7),
  };
});

export interface LigneAbonnementAdmin {
  id: string;
  statut: "essai" | "actif" | "en_retard" | "annule";
  mode_facturation: "manuel" | "stripe";
  periode_fin: string;
  plans_tarifaires: { nom: string } | null;
  restaurants: { id: string; nom: string; statut: StatutRestaurant; fuseau_horaire: string } | null;
}

export async function listeAbonnements(statut?: string): Promise<LigneAbonnementAdmin[]> {
  await exigerSuperAdmin();
  const supabase = await creerClientServeur();
  let requete = supabase
    .from("abonnements")
    .select(
      "id, statut, mode_facturation, periode_fin, plans_tarifaires(nom), restaurants(id, nom, statut, fuseau_horaire)",
    )
    .order("periode_fin", { ascending: true })
    .limit(300);
  if (statut && ["essai", "actif", "en_retard", "annule"].includes(statut)) {
    requete = requete.eq("statut", statut);
  }
  const { data, error } = await requete;
  if (error) throw new Error("Lecture des abonnements impossible");
  return (data ?? []) as unknown as LigneAbonnementAdmin[];
}

export async function revenusAbonnements(): Promise<
  { devise: string; montant: number; paiements: number }[]
> {
  await exigerSuperAdmin();
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("admin_revenus_abonnements");
  if (error) throw new Error("Lecture des revenus impossible");
  return ((data ?? []) as { devise: string; montant: number; paiements: number }[]).map((l) => ({
    devise: l.devise,
    montant: Number(l.montant),
    paiements: Number(l.paiements),
  }));
}

export async function historiqueStatuts(restaurantId: string) {
  await exigerSuperAdmin();
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("historique_suspensions")
    .select("id, ancien_statut, nouveau_statut, motif, acteur_type, cree_le")
    .eq("restaurant_id", restaurantId)
    .order("cree_le", { ascending: false })
    .limit(20);
  return (data ?? []) as {
    id: number;
    ancien_statut: StatutRestaurant;
    nouveau_statut: StatutRestaurant;
    motif: string | null;
    acteur_type: string;
    cree_le: string;
  }[];
}

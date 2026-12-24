import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { estPermission, PERMISSIONS, type Devise, type Permission } from "@restoeat/shared";
import { estSuperAdmin, obtenirUtilisateur } from "@/lib/auth/utilisateur";
import { creerClientServeur } from "@/lib/supabase/serveur";

export type StatutRestaurant = "actif" | "paiement_en_retard" | "suspendu" | "resilie";

export interface RestaurantResume {
  id: string;
  nom: string;
  slug: string;
  statut: StatutRestaurant;
  motifSuspension: string | null;
  roleCode: string;
  roleNom: string;
}

export interface RestaurantDetail {
  id: string;
  organisationId: string;
  nom: string;
  slug: string;
  statut: StatutRestaurant;
  raisonSociale: string | null;
  numeroEntreprise: string | null;
  numeroTva: string | null;
  adresse: string | null;
  codePostal: string | null;
  ville: string | null;
  pays: string;
  /** Position exacte (facultative) ; sinon la marketplace utilise le centre de la ville. */
  latitude: number | null;
  longitude: number | null;
  telephone: string | null;
  emailContact: string | null;
  devise: Devise;
  fuseauHoraire: string;
  heureDebutJournee: string;
}

/** Restaurants de l'utilisateur connecté (y compris suspendus, pour afficher le motif). */
export const mesRestaurants = cache(async (): Promise<RestaurantResume[]> => {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("mes_restaurants");
  if (error) throw new Error("Lecture des restaurants impossible");
  return (data ?? []).map(
    (ligne: {
      id: string;
      nom: string;
      slug: string;
      statut: StatutRestaurant;
      motif_suspension: string | null;
      role_code: string;
      role_nom: string;
    }) => ({
      id: ligne.id,
      nom: ligne.nom,
      slug: ligne.slug,
      statut: ligne.statut,
      motifSuspension: ligne.motif_suspension,
      roleCode: ligne.role_code,
      roleNom: ligne.role_nom,
    }),
  );
});

/** Détail d'un restaurant accessible (RLS) ; null si inexistant ou inaccessible. */
export const restaurantParId = cache(async (id: string): Promise<RestaurantDetail | null> => {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("restaurants")
    .select(
      "id, organisation_id, nom, slug, statut, raison_sociale, numero_entreprise, numero_tva, adresse, code_postal, ville, pays, latitude, longitude, telephone, email_contact, devise, fuseau_horaire, heure_debut_journee",
    )
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  return {
    id: data.id,
    organisationId: data.organisation_id,
    nom: data.nom,
    slug: data.slug,
    statut: data.statut,
    raisonSociale: data.raison_sociale,
    numeroEntreprise: data.numero_entreprise,
    numeroTva: data.numero_tva,
    adresse: data.adresse,
    codePostal: data.code_postal,
    ville: data.ville,
    pays: data.pays,
    latitude: data.latitude === null ? null : Number(data.latitude),
    longitude: data.longitude === null ? null : Number(data.longitude),
    telephone: data.telephone,
    emailContact: data.email_contact,
    devise: data.devise,
    fuseauHoraire: data.fuseau_horaire,
    heureDebutJournee: String(data.heure_debut_journee).slice(0, 5),
  };
});

/** Permissions de l'utilisateur dans un restaurant, calculées par la base (rôle + ajustements). */
export const mesPermissions = cache(async (restaurantId: string): Promise<Permission[]> => {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("mes_permissions", { restaurant: restaurantId });
  if (error) return [];
  return ((data ?? []) as string[]).filter(estPermission);
});

export interface AccesSupport {
  id: string;
  mode: "lecture" | "intervention";
  motif: string;
  /** Fin de l'accès (ISO 8601). */
  fin: string;
}

export interface ContexteRestaurant {
  restaurant: RestaurantDetail;
  resume: RestaurantResume;
  permissions: Permission[];
  /** Renseigné quand un Super Admin consulte le restaurant par un accès support. */
  support: AccesSupport | null;
}

/** Accès support en cours de l'administrateur connecté pour ce restaurant. */
export const monAccesSupport = cache(async (restaurantId: string): Promise<AccesSupport | null> => {
  const supabase = await creerClientServeur();
  const { data } = await supabase.rpc("mon_acces_support", { restaurant: restaurantId });
  const ligne = (data as AccesSupport[] | null)?.[0];
  return ligne ? { id: ligne.id, mode: ligne.mode, motif: ligne.motif, fin: ligne.fin } : null;
});

/** Contexte d'un restaurant ouvert par un accès support (Super Admin uniquement). */
async function contexteSupport(slug: string): Promise<ContexteRestaurant | null> {
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur || !estSuperAdmin(utilisateur)) return null;
  const supabase = await creerClientServeur();
  const { data } = await supabase.from("restaurants").select("id").eq("slug", slug).maybeSingle();
  if (!data) return null;
  const support = await monAccesSupport(data.id);
  if (!support) return null;
  const restaurant = await restaurantParId(data.id);
  if (!restaurant) return null;
  // En lecture, tout le menu est visible mais la base refuse toute modification.
  const permissions =
    support.mode === "intervention" ? await mesPermissions(data.id) : [...PERMISSIONS];
  return {
    restaurant,
    support,
    permissions,
    resume: {
      id: restaurant.id,
      nom: restaurant.nom,
      slug: restaurant.slug,
      statut: restaurant.statut,
      motifSuspension: null,
      roleCode: "support",
      roleNom:
        support.mode === "intervention"
          ? "Accès support (intervention)"
          : "Accès support (lecture)",
    },
  };
}

/**
 * Contexte de l'espace restaurant à partir de l'adresse /app/<slug>.
 * - "introuvable" : pas de restaurant à ce nom pour cet utilisateur (on ne révèle pas s'il existe).
 * - "suspendu" : le restaurant existe mais son accès est coupé.
 */
export const contexteRestaurant = cache(
  async (
    slug: string,
  ): Promise<
    | { etat: "ok"; contexte: ContexteRestaurant }
    | { etat: "suspendu"; resume: RestaurantResume }
    | { etat: "introuvable" }
  > => {
    const resume = (await mesRestaurants()).find((restaurant) => restaurant.slug === slug);
    if (!resume || resume.statut === "suspendu") {
      const support = await contexteSupport(slug);
      if (support) return { etat: "ok", contexte: support };
      return resume ? { etat: "suspendu", resume } : { etat: "introuvable" };
    }
    const [restaurant, permissions] = await Promise.all([
      restaurantParId(resume.id),
      mesPermissions(resume.id),
    ]);
    if (!restaurant) return { etat: "introuvable" };
    return { etat: "ok", contexte: { restaurant, resume, permissions, support: null } };
  },
);

/**
 * Pour une page de l'espace restaurant : contexte si l'utilisateur a la permission demandée,
 * null si le restaurant est suspendu (la mise en page affiche alors le blocage), page 404 sinon.
 */
export async function exigerContexte(
  slug: string,
  permission: Permission | null,
): Promise<ContexteRestaurant | null> {
  const resultat = await contexteRestaurant(slug);
  if (resultat.etat === "suspendu") return null;
  if (resultat.etat === "introuvable") notFound();
  if (permission && !resultat.contexte.permissions.includes(permission)) notFound();
  return resultat.contexte;
}

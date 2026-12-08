import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { estPermission, type Devise, type Permission } from "@restoeat/shared";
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
      "id, organisation_id, nom, slug, statut, raison_sociale, numero_entreprise, numero_tva, adresse, code_postal, ville, pays, telephone, email_contact, devise, fuseau_horaire, heure_debut_journee",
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

export interface ContexteRestaurant {
  restaurant: RestaurantDetail;
  resume: RestaurantResume;
  permissions: Permission[];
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
    if (!resume) return { etat: "introuvable" };
    if (resume.statut === "suspendu") return { etat: "suspendu", resume };
    const [restaurant, permissions] = await Promise.all([
      restaurantParId(resume.id),
      mesPermissions(resume.id),
    ]);
    if (!restaurant) return { etat: "introuvable" };
    return { etat: "ok", contexte: { restaurant, resume, permissions } };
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

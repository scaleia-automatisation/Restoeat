import "server-only";
import { cache } from "react";
import { estPermission, type Permission } from "@restoeat/shared";
import { creerClientServeur } from "@/lib/supabase/serveur";

export interface MembreEquipe {
  employeId: string;
  utilisateurId: string;
  prenom: string;
  nom: string;
  /** Adresse e-mail ; null pour un compte par identifiant. */
  email: string | null;
  identifiant: string | null;
  roleId: string;
  roleNom: string;
  roleNiveau: number;
  actif: boolean;
  pinDefini: boolean;
}

export interface RoleEquipe {
  id: string;
  code: string;
  nom: string;
  niveau: number;
  systeme: boolean;
  permissions: Permission[];
}

export interface InvitationEnAttente {
  id: string;
  email: string;
  roleId: string;
  expireLe: string;
}

export interface MonInvitation {
  id: string;
  restaurantNom: string;
  roleNom: string;
  expireLe: string;
}

export async function equipeRestaurant(restaurantId: string): Promise<MembreEquipe[]> {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("equipe_restaurant", { restaurant: restaurantId });
  if (error) throw new Error("Lecture de l'équipe impossible");
  return (
    (data ?? []) as {
      employe_id: string;
      utilisateur_id: string;
      prenom: string;
      nom: string;
      email: string | null;
      identifiant: string | null;
      role_id: string;
      role_nom: string;
      role_niveau: number;
      actif: boolean;
      pin_defini: boolean;
    }[]
  ).map((ligne) => ({
    employeId: ligne.employe_id,
    utilisateurId: ligne.utilisateur_id,
    prenom: ligne.prenom,
    nom: ligne.nom,
    email: ligne.email,
    identifiant: ligne.identifiant,
    roleId: ligne.role_id,
    roleNom: ligne.role_nom,
    roleNiveau: ligne.role_niveau,
    actif: ligne.actif,
    pinDefini: ligne.pin_defini,
  }));
}

/** Rôles système et rôles personnalisés du restaurant, du plus élevé au plus bas. */
export const rolesRestaurant = cache(async (restaurantId: string): Promise<RoleEquipe[]> => {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("roles")
    .select("id, code, nom, niveau, systeme, restaurant_id, roles_permissions(permission_code)")
    .or(`restaurant_id.is.null,restaurant_id.eq.${restaurantId}`)
    .order("niveau", { ascending: false })
    .order("nom");
  if (error) throw new Error("Lecture des rôles impossible");
  return (data ?? []).map((role) => ({
    id: role.id,
    code: role.code,
    nom: role.nom,
    niveau: role.niveau,
    systeme: role.systeme,
    permissions: (role.roles_permissions as { permission_code: string }[])
      .map((ligne) => ligne.permission_code)
      .filter(estPermission),
  }));
});

export async function invitationsEnAttente(restaurantId: string): Promise<InvitationEnAttente[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("invitations")
    .select("id, email, role_id, expire_le")
    .eq("restaurant_id", restaurantId)
    .is("acceptee_le", null)
    .is("annulee_le", null)
    .gt("expire_le", new Date().toISOString())
    .order("cree_le", { ascending: false });
  return (data ?? []).map((ligne) => ({
    id: ligne.id,
    email: ligne.email,
    roleId: ligne.role_id,
    expireLe: ligne.expire_le,
  }));
}

/** Permissions ajoutées ou retirées à la main pour chaque employé (Premium). */
export async function permissionsParticulieres(
  restaurantId: string,
): Promise<Map<string, Map<Permission, boolean>>> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("permissions_employes")
    .select("employe_id, permission_code, accordee, employes!inner(restaurant_id)")
    .eq("employes.restaurant_id", restaurantId);
  const resultat = new Map<string, Map<Permission, boolean>>();
  for (const ligne of data ?? []) {
    if (!estPermission(ligne.permission_code)) continue;
    const parEmploye = resultat.get(ligne.employe_id) ?? new Map<Permission, boolean>();
    parEmploye.set(ligne.permission_code, ligne.accordee);
    resultat.set(ligne.employe_id, parEmploye);
  }
  return resultat;
}

export async function mesInvitations(): Promise<MonInvitation[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase.rpc("mes_invitations");
  return (
    (data ?? []) as { id: string; restaurant_nom: string; role_nom: string; expire_le: string }[]
  ).map((ligne) => ({
    id: ligne.id,
    restaurantNom: ligne.restaurant_nom,
    roleNom: ligne.role_nom,
    expireLe: ligne.expire_le,
  }));
}

/** Rang de l'utilisateur dans le restaurant : il ne peut attribuer que les rôles de rang inférieur ou égal. */
export function monNiveau(roles: RoleEquipe[], roleCode: string, support: boolean): number {
  if (support || roleCode === "proprietaire") return 100;
  return roles.find((role) => role.code === roleCode)?.niveau ?? 0;
}

export interface MonCodePin {
  restaurantId: string;
  restaurantNom: string;
  pinDefini: boolean;
}

/** Restaurants où l'utilisateur travaille, avec l'état de son code PIN. */
export async function mesCodesPin(): Promise<MonCodePin[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase.rpc("mes_codes_pin");
  return (
    (data ?? []) as { restaurant_id: string; restaurant_nom: string; pin_defini: boolean }[]
  ).map((ligne) => ({
    restaurantId: ligne.restaurant_id,
    restaurantNom: ligne.restaurant_nom,
    pinDefini: ligne.pin_defini,
  }));
}

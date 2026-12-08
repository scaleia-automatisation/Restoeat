import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { creerClientServeur } from "@/lib/supabase/serveur";

export interface UtilisateurConnecte {
  id: string;
  email: string | null;
  prenom: string;
  nom: string;
  telephone: string | null;
  roles: string[];
  /** Niveau d'authentification de la session : aal1 (mot de passe) ou aal2 (double authentification). */
  niveau: "aal1" | "aal2";
  /** Vrai si l'utilisateur a une double authentification active. */
  doubleAuthentificationActive: boolean;
}

/**
 * Utilisateur de la requête en cours, vérifié auprès de Supabase (jamais à partir du seul cookie).
 * Mis en cache pour la durée de la requête.
 */
export const obtenirUtilisateur = cache(async (): Promise<UtilisateurConnecte | null> => {
  const supabase = await creerClientServeur();
  const { data: authData, error } = await supabase.auth.getUser();
  if (error || !authData.user) return null;
  const user = authData.user;

  const [{ data: profil }, { data: roles }, { data: niveau }] = await Promise.all([
    supabase.from("utilisateurs").select("prenom, nom, telephone").eq("id", user.id).maybeSingle(),
    supabase.from("utilisateurs_roles").select("role").eq("utilisateur_id", user.id),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
  ]);

  return {
    id: user.id,
    email: user.email ?? null,
    prenom: profil?.prenom ?? "",
    nom: profil?.nom ?? "",
    telephone: profil?.telephone ?? null,
    roles: (roles ?? []).map((ligne: { role: string }) => ligne.role),
    niveau: niveau?.currentLevel === "aal2" ? "aal2" : "aal1",
    doubleAuthentificationActive: niveau?.nextLevel === "aal2",
  };
});

/** Exige un utilisateur connecté, sinon renvoie vers la connexion puis revient ici. */
export async function exigerUtilisateur(cheminRetour: string): Promise<UtilisateurConnecte> {
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) redirect(`/connexion?suivant=${encodeURIComponent(cheminRetour)}`);
  // Une session avec double authentification active mais non validée doit d'abord la valider.
  if (utilisateur.doubleAuthentificationActive && utilisateur.niveau !== "aal2") {
    redirect(`/connexion/double-authentification?suivant=${encodeURIComponent(cheminRetour)}`);
  }
  return utilisateur;
}

export function estSuperAdmin(utilisateur: UtilisateurConnecte): boolean {
  return utilisateur.roles.includes("super_admin");
}

/** Page d'arrivée après connexion : administration pour le Super Admin, sinon ses restaurants. */
export function accueilApresConnexion(utilisateur: Pick<UtilisateurConnecte, "roles">): string {
  return utilisateur.roles.includes("super_admin") ? "/admin" : "/app";
}

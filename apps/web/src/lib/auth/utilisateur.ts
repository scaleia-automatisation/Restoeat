import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { redirectionConnexionInachevee } from "./redirection";

export interface UtilisateurConnecte {
  id: string;
  email: string | null;
  prenom: string;
  nom: string;
  telephone: string | null;
  roles: string[];
  /** Vrai si le compte exige un code par e-mail à chaque connexion (comptes Super Admin). */
  doubleAuthentificationActive: boolean;
  /** Vrai si le code e-mail a été validé pendant cette session de connexion. */
  doubleAuthentificationValidee: boolean;
}

/** Les comptes d'administration de la plateforme doivent valider un code reçu par e-mail. */
export function doubleAuthentificationRequise(roles: string[]): boolean {
  return roles.includes("super_admin");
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

  const [{ data: profil }, { data: rolesData }] = await Promise.all([
    supabase.from("utilisateurs").select("prenom, nom, telephone").eq("id", user.id).maybeSingle(),
    supabase.from("utilisateurs_roles").select("role").eq("utilisateur_id", user.id),
  ]);
  const roles = (rolesData ?? []).map((ligne: { role: string }) => ligne.role);
  const doubleAuthentificationActive = doubleAuthentificationRequise(roles);

  // La base décide (session validée par code e-mail) : même règle que les politiques RLS.
  let doubleAuthentificationValidee = false;
  if (doubleAuthentificationActive) {
    const { data } = await supabase.rpc("double_authentification_validee");
    doubleAuthentificationValidee = data === true;
  }

  return {
    id: user.id,
    email: user.email ?? null,
    prenom: profil?.prenom ?? "",
    nom: profil?.nom ?? "",
    telephone: profil?.telephone ?? null,
    roles,
    doubleAuthentificationActive,
    doubleAuthentificationValidee,
  };
});

/** Exige un utilisateur connecté, sinon renvoie vers la connexion puis revient ici. */
export async function exigerUtilisateur(cheminRetour: string): Promise<UtilisateurConnecte> {
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) redirect(`/connexion?suivant=${encodeURIComponent(cheminRetour)}`);
  // Connexion inachevée (code e-mail non saisi) : l'administration demande le code, le reste
  // (espace restaurant, compte) affiche la page de connexion pour pouvoir changer de compte.
  if (utilisateur.doubleAuthentificationActive && !utilisateur.doubleAuthentificationValidee) {
    redirect(redirectionConnexionInachevee(cheminRetour));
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

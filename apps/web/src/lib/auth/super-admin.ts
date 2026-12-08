import "server-only";
import { redirect } from "next/navigation";
import {
  estSuperAdmin,
  exigerUtilisateur,
  obtenirUtilisateur,
  type UtilisateurConnecte,
} from "./utilisateur";

/**
 * Super Admin connecté avec la double authentification validée (aal2), sinon null.
 * La base vérifie la même chose (prive.est_super_admin) : ce contrôle évite seulement un appel inutile.
 */
export async function superAdminVerifie(): Promise<UtilisateurConnecte | null> {
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur || !estSuperAdmin(utilisateur) || utilisateur.niveau !== "aal2") return null;
  return utilisateur;
}

/**
 * Garde des pages d'administration : redirige vers la bonne étape (connexion, activation ou
 * validation de la double authentification) au lieu de laisser la base refuser la lecture.
 */
export async function exigerSuperAdmin(): Promise<UtilisateurConnecte> {
  const utilisateur = await exigerUtilisateur("/admin");
  if (!estSuperAdmin(utilisateur)) redirect("/compte");
  if (!utilisateur.doubleAuthentificationActive) {
    redirect("/compte/securite?obligatoire=1&suivant=/admin");
  }
  if (utilisateur.niveau !== "aal2") redirect("/connexion/double-authentification?suivant=/admin");
  return utilisateur;
}

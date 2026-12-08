import "server-only";
import { estSuperAdmin, obtenirUtilisateur, type UtilisateurConnecte } from "./utilisateur";

/**
 * Super Admin connecté avec la double authentification validée (aal2), sinon null.
 * La base vérifie la même chose (prive.est_super_admin) : ce contrôle évite seulement un appel inutile.
 */
export async function superAdminVerifie(): Promise<UtilisateurConnecte | null> {
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur || !estSuperAdmin(utilisateur) || utilisateur.niveau !== "aal2") return null;
  return utilisateur;
}

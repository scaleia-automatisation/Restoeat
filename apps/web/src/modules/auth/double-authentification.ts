"use server";

import { type Resultat, echec, succes } from "@restoeat/shared";
import { envoyerCodeDoubleAuthentification } from "@/lib/auth/double-authentification";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";

/** Envoie (ou renvoie) un code de double authentification à l'adresse e-mail du compte. */
export async function demanderCodeDoubleAuthentification(): Promise<Resultat<{ envoye: true }>> {
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) return echec("NON_AUTHENTIFIE", "Reconnectez-vous.");
  if (!utilisateur.doubleAuthentificationActive) {
    return echec("CONFLIT", "La double authentification n'est pas demandée pour ce compte.");
  }
  if (utilisateur.doubleAuthentificationValidee) {
    return echec("CONFLIT", "Cette connexion est déjà vérifiée.");
  }
  const envoi = await envoyerCodeDoubleAuthentification();
  if (!envoi.ok) return echec(envoi.raison, envoi.message);
  return succes({ envoye: true });
}

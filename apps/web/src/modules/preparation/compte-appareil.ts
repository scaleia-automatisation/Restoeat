import "server-only";
import { randomBytes } from "node:crypto";
import type { creerClientAdmin } from "@/lib/supabase/admin";

/**
 * Compte technique d'un appareil appairé (écran ou Print Bridge) : adresse interne jamais
 * affichée, mot de passe aléatoire jamais conservé. Renvoie de quoi ouvrir la session une fois.
 */
export async function creerCompteAppareil(
  admin: ReturnType<typeof creerClientAdmin>,
  appareil: string,
  prenom: string,
): Promise<{ email: string; motDePasse: string } | null> {
  const email = `appareil-${appareil}@appareils.restoeat.local`;
  const motDePasse = randomBytes(32).toString("base64url");
  const { data: compte, error } = await admin.auth.admin.createUser({
    email,
    password: motDePasse,
    email_confirm: true,
    user_metadata: { prenom },
  });
  if (error || !compte.user) return null;
  const { error: erreurLien } = await admin.rpc("lier_compte_appareil", {
    appareil,
    utilisateur: compte.user.id,
  });
  if (erreurLien) {
    await admin.auth.admin.deleteUser(compte.user.id);
    return null;
  }
  return { email, motDePasse };
}

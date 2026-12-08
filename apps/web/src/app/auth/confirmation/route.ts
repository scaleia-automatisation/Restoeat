import type { EmailOtpType } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { cheminRedirectionSur } from "@restoeat/shared";
import { creerClientServeur } from "@/lib/supabase/serveur";

const TYPES_ACCEPTES: EmailOtpType[] = ["email", "signup", "recovery", "email_change", "invite"];

/**
 * Lien reçu par e-mail : confirmation d'adresse, réinitialisation du mot de passe ou invitation.
 * Les redirections sont relatives pour rester sur le même domaine que les cookies de session.
 */
export async function GET(requete: NextRequest) {
  const parametres = requete.nextUrl.searchParams;
  const jeton = parametres.get("token_hash");
  const type = parametres.get("type") as EmailOtpType | null;
  const suivant = cheminRedirectionSur(parametres.get("suivant"), "/compte");

  if (!jeton || !type || !TYPES_ACCEPTES.includes(type))
    redirect("/connexion?message=lien-invalide");

  const supabase = await creerClientServeur();
  const { error } = await supabase.auth.verifyOtp({ token_hash: jeton, type });
  if (error) redirect("/connexion?message=lien-invalide");
  redirect(suivant);
}

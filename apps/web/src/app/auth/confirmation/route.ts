import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { cheminRedirectionSur } from "@restoeat/shared";
import { creerClientServeur } from "@/lib/supabase/serveur";

const TYPES_ACCEPTES: EmailOtpType[] = ["email", "signup", "recovery", "email_change"];

/** Lien reçu par e-mail : confirmation d'adresse ou réinitialisation du mot de passe. */
export async function GET(requete: NextRequest) {
  const parametres = requete.nextUrl.searchParams;
  const jeton = parametres.get("token_hash");
  const type = parametres.get("type") as EmailOtpType | null;
  const suivant = cheminRedirectionSur(parametres.get("suivant"), "/compte");

  const erreur = new URL("/connexion?message=lien-invalide", requete.url);
  if (!jeton || !type || !TYPES_ACCEPTES.includes(type)) return NextResponse.redirect(erreur);

  const supabase = await creerClientServeur();
  const { error } = await supabase.auth.verifyOtp({ token_hash: jeton, type });
  if (error) return NextResponse.redirect(erreur);
  return NextResponse.redirect(new URL(suivant, requete.url));
}

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { lireEnvPublic, supabaseConfigure } from "@/lib/env";

/**
 * Rafraîchit la session Supabase à chaque navigation et renvoie les cookies mis à jour.
 * Les contrôles d'accès (rôle, restaurant suspendu) sont faits dans les pages et en base,
 * jamais uniquement ici.
 */
export async function rafraichirSession(requete: NextRequest): Promise<NextResponse> {
  let reponse = NextResponse.next({ request: requete });
  if (!supabaseConfigure()) return reponse;

  const env = lireEnvPublic();
  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return requete.cookies.getAll();
        },
        setAll(cookiesAEcrire, entetes) {
          for (const { name, value } of cookiesAEcrire) requete.cookies.set(name, value);
          reponse = NextResponse.next({ request: requete });
          for (const { name, value, options } of cookiesAEcrire) {
            reponse.cookies.set(name, value, options);
          }
          for (const [cle, valeur] of Object.entries(entetes ?? {})) {
            reponse.headers.set(cle, valeur);
          }
        },
      },
    },
  );

  // Déclenche la vérification et, si besoin, le rafraîchissement du jeton.
  await supabase.auth.getClaims();
  return reponse;
}

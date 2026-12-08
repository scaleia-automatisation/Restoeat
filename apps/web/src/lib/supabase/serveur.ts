import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { lireEnvPublic } from "@/lib/env";

/**
 * Client Supabase côté serveur, avec la session de l'utilisateur (RLS appliquée).
 * À créer à chaque requête, jamais partagé entre requêtes.
 */
export async function creerClientServeur() {
  const env = lireEnvPublic();
  const magasinCookies = await cookies();
  return createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return magasinCookies.getAll();
        },
        setAll(cookiesAEcrire) {
          try {
            for (const { name, value, options } of cookiesAEcrire) {
              magasinCookies.set(name, value, options);
            }
          } catch {
            // Appelé depuis un Server Component : l'écriture est impossible ici,
            // le proxy (src/proxy.ts) se charge de rafraîchir la session.
          }
        },
      },
    },
  );
}

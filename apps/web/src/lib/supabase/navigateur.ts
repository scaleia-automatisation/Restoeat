import { createBrowserClient } from "@supabase/ssr";
import { lireEnvPublic } from "@/lib/env";

/** Client Supabase pour les composants exécutés dans le navigateur (RLS appliquée). */
export function creerClientNavigateur() {
  const env = lireEnvPublic();
  return createBrowserClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}

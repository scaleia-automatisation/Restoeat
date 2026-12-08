import "server-only";
import { createClient } from "@supabase/supabase-js";
import { lireEnvPublic } from "@/lib/env";
import { lireEnvServeur } from "@/lib/env-serveur";

/**
 * Client avec la clé secrète : CONTOURNE RLS.
 * Réservé à trois usages côté serveur : webhook Stripe, actions Super Admin,
 * appairage des appareils (docs/ARCHITECTURE.md §5). Ne jamais l'utiliser
 * pour une action déclenchée par un restaurateur sans vérification préalable.
 */
export function creerClientAdmin() {
  const { NEXT_PUBLIC_SUPABASE_URL } = lireEnvPublic();
  const { SUPABASE_SECRET_KEY } = lireEnvServeur();
  return createClient(NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

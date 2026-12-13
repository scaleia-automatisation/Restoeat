import "server-only";
import { unstable_cache } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { lireEnvPublic } from "@/lib/env";

/** Étiquette du cache, invalidée quand le Super Admin enregistre les Paramètres de la plateforme. */
export const ETIQUETTE_CONTACT_SUPPORT = "contact-support";

/**
 * Téléphone du support (Paramètres de la plateforme, « Téléphone du support ») pour le pied de page
 * public. Lu sans cookies (clé publique, fonction informations_legales) et mis en cache pour ne pas
 * rendre toutes les pages dynamiques. Une lecture impossible n'empêche jamais l'affichage.
 */
export const telephoneSupport = unstable_cache(
  async (): Promise<string | null> => {
    try {
      const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } = lireEnvPublic();
      const supabase = createClient(
        NEXT_PUBLIC_SUPABASE_URL,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
        {
          auth: { autoRefreshToken: false, persistSession: false },
        },
      );
      const { data } = await supabase.rpc("informations_legales");
      const contact = ((data ?? {}) as Record<string, unknown>).contact_support as
        Record<string, unknown> | undefined;
      const telephone = contact?.telephone;
      return typeof telephone === "string" && telephone.trim() ? telephone.trim() : null;
    } catch {
      return null;
    }
  },
  ["telephone-support"],
  { revalidate: 300, tags: [ETIQUETTE_CONTACT_SUPPORT] },
);

/** Lien tel: d'un numéro affiché (« +221 77 500 00 00 » → « tel:+221775000000 »). */
export function lienTelephone(telephone: string): string {
  return `tel:${telephone.replace(/[^\d+]/g, "")}`;
}

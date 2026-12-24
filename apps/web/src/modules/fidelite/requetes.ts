import "server-only";
import { creerClientServeur } from "@/lib/supabase/serveur";

/** La fidélité est-elle active dans ce restaurant ? */
export async function fideliteActive(restaurantId: string): Promise<boolean> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("parametres_restaurants")
    .select("fidelite_depuis")
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  return Boolean(data?.fidelite_depuis);
}

/**
 * Points du visiteur dans ce restaurant. `null` : fidélité désactivée ;
 * `{ points: null }` : visiteur sans compte, ou compte que le restaurant ne connaît pas encore.
 */
export async function mesPointsFidelite(
  restaurantId: string,
): Promise<{ points: number | null } | null> {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("mes_points_fidelite", { restaurant: restaurantId });
  return error ? null : (data as { points: number | null } | null);
}

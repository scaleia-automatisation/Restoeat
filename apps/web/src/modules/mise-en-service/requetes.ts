import "server-only";
import { creerClientServeur } from "@/lib/supabase/serveur";
import type { EtatMiseEnService } from "./etapes";

export async function etatMiseEnService(restaurantId: string): Promise<EtatMiseEnService | null> {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("etat_mise_en_service", { restaurant: restaurantId });
  if (error || !data) return null;
  return data as EtatMiseEnService;
}

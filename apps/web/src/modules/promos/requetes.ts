import "server-only";
import { creerClientServeur } from "@/lib/supabase/serveur";

export interface CodePromo {
  id: string;
  code: string;
  pourcentage: number;
  /** Jours inclus, « AAAA-MM-JJ ». */
  debut: string;
  fin: string;
  actif: boolean;
  /** Commandes non annulées passées avec ce code. */
  utilisations: number;
}

/** Codes promo du restaurant, les plus récents d'abord (R9.19). */
export async function codesPromo(restaurantId: string): Promise<CodePromo[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("codes_promo")
    .select("id, code, pourcentage, debut_le, fin_le, actif, commandes(count)")
    .eq("restaurant_id", restaurantId)
    .neq("commandes.statut", "annulee")
    .order("cree_le", { ascending: false });
  return (data ?? []).map((ligne) => ({
    id: ligne.id as string,
    code: ligne.code as string,
    pourcentage: ligne.pourcentage as number,
    debut: ligne.debut_le as string,
    fin: ligne.fin_le as string,
    actif: ligne.actif as boolean,
    utilisations: (ligne.commandes as unknown as { count: number }[])[0]?.count ?? 0,
  }));
}

import "server-only";
import type { TypeRemise } from "@restoeat/shared";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { mesPermissions } from "@/modules/restaurants/requetes";

export interface ProfilRemise {
  id: string;
  nom: string;
  type: TypeRemise;
  /** Pourcentage entier ou montant ; 0 : pas encore réglé. */
  valeur: number;
  actif: boolean;
  /** Un repas par employé et par jour. */
  employe: boolean;
}

export interface MotifRemise {
  id: string;
  libelle: string;
}

/** Ce que l'équipe peut accorder à la caisse et au comptoir. */
export interface ReglagesRemise {
  profils: ProfilRemise[];
  motifs: MotifRemise[];
}

/** Tous les profils de remise du restaurant, dans leur ordre de création (R9.21). */
export async function profilsRemise(restaurantId: string): Promise<ProfilRemise[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("profils_remise")
    .select("id, nom, type, valeur, actif, employe")
    .eq("restaurant_id", restaurantId)
    .order("cree_le");
  return (data ?? []) as ProfilRemise[];
}

export async function motifsRemise(restaurantId: string): Promise<MotifRemise[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("motifs_remise")
    .select("id, libelle")
    .eq("restaurant_id", restaurantId)
    .order("cree_le");
  return (data ?? []) as MotifRemise[];
}

/** Remises proposées à l'équipe ; `null` si le compte n'a pas le droit d'en accorder. */
export async function reglagesRemise(restaurantId: string): Promise<ReglagesRemise | null> {
  const permissions = await mesPermissions(restaurantId);
  if (!permissions.includes("remises.accorder")) return null;
  const [profils, motifs] = await Promise.all([
    profilsRemise(restaurantId),
    motifsRemise(restaurantId),
  ]);
  return { profils: profils.filter((profil) => profil.actif && profil.valeur > 0), motifs };
}

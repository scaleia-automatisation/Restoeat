"use server";

import { revalidatePath } from "next/cache";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { mesPermissions, restaurantParId } from "@/modules/restaurants/requetes";

export interface ClientTrouve {
  id: string;
  prenom: string;
  nom: string;
  telephone: string;
  carte: string;
  points: number;
  /** Profil de remise choisi sur sa fiche (R9.21). */
  profilRemiseId: string | null;
}

/** Clients du restaurant par nom, téléphone ou carte, avec leurs points (R16.7). */
export async function chercherClients(
  restaurantId: string,
  recherche: string,
): Promise<ClientTrouve[]> {
  if (typeof recherche !== "string" || recherche.trim().length < 2) return [];
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("chercher_clients", {
    restaurant: restaurantId,
    recherche: recherche.slice(0, 60),
  });
  if (error) throw new Error("Recherche impossible");
  type Ligne = {
    id: string;
    prenom: string | null;
    nom: string | null;
    telephone: string | null;
    carte_fidelite: string | null;
    points: number;
    profil_remise_id: string | null;
  };
  return ((data ?? []) as Ligne[]).map((ligne) => ({
    id: ligne.id,
    prenom: ligne.prenom ?? "",
    nom: ligne.nom ?? "",
    telephone: ligne.telephone ?? "",
    carte: ligne.carte_fidelite ?? "",
    points: ligne.points,
    profilRemiseId: ligne.profil_remise_id,
  }));
}

/** Active ou arrête la fidélité. Les points déjà gagnés sont gardés. */
export async function basculerFidelite(restaurantId: string, active: boolean): Promise<void> {
  const [restaurant, permissions] = await Promise.all([
    restaurantParId(restaurantId),
    mesPermissions(restaurantId),
  ]);
  if (!restaurant || !(permissions as string[]).includes("parametres.modifier")) return;
  const supabase = await creerClientServeur();
  await supabase
    .from("parametres_restaurants")
    .update({ fidelite_depuis: active ? new Date().toISOString() : null })
    .eq("restaurant_id", restaurantId);
  revalidatePath(`/app/${restaurant.slug}`, "layout");
}

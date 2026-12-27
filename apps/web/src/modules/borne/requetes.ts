import "server-only";
import { cookies } from "next/headers";
import { creerClientServeur } from "@/lib/supabase/serveur";
import type { Vitrine } from "@/modules/marketplace/requetes";

/** Cookie de l'appareil qui sert de borne : la clé du restaurant (R17.23). */
export const COOKIE_BORNE = "restoeat_borne";

export async function jetonBorne(): Promise<string | null> {
  return (await cookies()).get(COOKIE_BORNE)?.value ?? null;
}

/** Restaurant dont cette clé ouvre la borne. */
export async function slugBorne(jeton: string): Promise<string | null> {
  if (!/^[0-9a-f]{32}$/.test(jeton)) return null;
  const supabase = await creerClientServeur();
  const { data } = await supabase.rpc("borne_restaurant", { jeton_borne: jeton });
  return (data as string | null) ?? null;
}

export interface ReglagesBorne {
  /** Cet appareil peut commander : il a la clé, ou un employé y est connecté. */
  autorisee: boolean;
  fidelite: boolean;
  /** Codes des moyens de paiement acceptés, dans l'ordre du restaurant. */
  moyens: string[];
  /** Langues choisies par le restaurant ; `null` : pas encore réglées. */
  langues: string[] | null;
}

export async function reglagesBorne(slug: string): Promise<ReglagesBorne | null> {
  const supabase = await creerClientServeur();
  const { data } = await supabase.rpc("reglages_borne", {
    slug_restaurant: slug,
    jeton_borne: await jetonBorne(),
  });
  return (data as ReglagesBorne | null) ?? null;
}

export type ModeBorne = "sur_place" | "emporter";

/**
 * Modes proposés à la borne, ouverts en ce moment ou non. Le client est sur place : jamais de
 * livraison (R17.22). Un mode sans horaires propres suit ceux du restaurant.
 */
export function modesBorne({ modes, horaires, restaurant }: Vitrine): {
  mode: ModeBorne;
  ouvert: boolean;
}[] {
  const ouvert = ({ mode, ouvert }: Vitrine["modes"][number]) =>
    horaires.some((horaire) => horaire.mode === mode) ? ouvert : restaurant.ouvert;
  const surPlace = modes.filter(({ mode }) => mode === "sur_place");
  const emporter = modes.filter(({ mode }) => mode === "emporter" || mode === "click_collect");
  return [
    ...(surPlace.length > 0 ? [{ mode: "sur_place" as const, ouvert: surPlace.some(ouvert) }] : []),
    ...(emporter.length > 0 ? [{ mode: "emporter" as const, ouvert: emporter.some(ouvert) }] : []),
  ];
}

/** Clé et imprimante de la borne, pour ceux qui gèrent le matériel. */
export async function borneDuRestaurant(restaurantId: string) {
  const supabase = await creerClientServeur();
  const [{ data: borne }, { data: imprimantes }] = await Promise.all([
    supabase
      .from("bornes")
      .select("jeton, imprimante_id")
      .eq("restaurant_id", restaurantId)
      .maybeSingle(),
    supabase
      .from("imprimantes")
      .select("id, nom")
      .eq("restaurant_id", restaurantId)
      .eq("usage", "ticket")
      .eq("actif", true)
      .order("cree_le"),
  ]);
  return {
    jeton: (borne?.jeton as string | undefined) ?? null,
    imprimanteId: (borne?.imprimante_id as string | null | undefined) ?? null,
    imprimantes: (imprimantes ?? []) as { id: string; nom: string }[],
  };
}

/** Langues choisies pour la borne (R17.24) ; `null` : pas encore réglées. */
export async function languesChoisies(restaurantId: string): Promise<string[] | null> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("parametres_restaurants")
    .select("langues_borne")
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  return (data?.langues_borne as string[] | null | undefined) ?? null;
}

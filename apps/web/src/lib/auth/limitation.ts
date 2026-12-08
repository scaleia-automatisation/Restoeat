import "server-only";
import { createHash } from "node:crypto";
import { creerClientAdmin } from "@/lib/supabase/admin";

/** Au-delà de ces seuils sur 15 minutes, la connexion est bloquée temporairement. */
export const MAX_ECHECS_PAR_COMPTE = 5;
export const MAX_ECHECS_PAR_IP = 20;

export function empreinteCle(cle: string): string {
  return createHash("sha256").update(cle.trim().toLowerCase()).digest("hex");
}

export async function connexionBloquee(cle: string, ip: string | null): Promise<boolean> {
  const { data, error } = await creerClientAdmin()
    .rpc("echecs_connexion_recents", { cle: empreinteCle(cle), ip })
    .single<{ echecs_cle: number; echecs_ip: number }>();
  if (error || !data) {
    // Par prudence, une vérification impossible n'ouvre pas la porte : on bloque.
    console.error("Vérification des tentatives impossible", { code: error?.code });
    return true;
  }
  return data.echecs_cle >= MAX_ECHECS_PAR_COMPTE || data.echecs_ip >= MAX_ECHECS_PAR_IP;
}

export async function enregistrerTentative(cle: string, ip: string | null, reussie: boolean) {
  const { error } = await creerClientAdmin()
    .from("tentatives_connexion")
    .insert({ cle_empreinte: empreinteCle(cle), adresse_ip: ip, reussie });
  if (error) console.error("Enregistrement de la tentative impossible", { code: error.code });
}

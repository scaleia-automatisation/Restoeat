"use server";

import { revalidatePath } from "next/cache";
import { numeroCommande, type NumeroDeCommande } from "@restoeat/shared";
import { erreurSimple, type EtatFormulaire } from "@/lib/formulaire";
import { creerClientServeur } from "@/lib/supabase/serveur";

function messageErreur(error: { code?: string; message: string }): EtatFormulaire {
  if (error.code === "42501") {
    return erreurSimple("ACCES_REFUSE", "Vous n'avez pas le droit de modifier les réglages.");
  }
  if (error.code === "22023") return erreurSimple("DONNEES_INVALIDES", `${error.message}.`);
  return erreurSimple("SERVICE_INDISPONIBLE", "Action impossible. Réessayez.");
}

/** Passer une étape (on peut y revenir) ou la reprendre. */
export async function passerEtape(
  slug: string,
  restaurantId: string,
  etape: string,
  passee: boolean,
): Promise<EtatFormulaire> {
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("passer_etape_mise_en_service", {
    restaurant: restaurantId,
    etape,
    passee,
  });
  if (error) return messageErreur(error);
  revalidatePath(`/app/${slug}`, "layout");
  return { ok: true, message: passee ? "Étape passée." : "Étape reprise." };
}

/** Commande de test : marquée « test », hors chiffres, jamais encaissée. */
export async function lancerCommandeTest(
  slug: string,
  restaurantId: string,
): Promise<EtatFormulaire> {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("creer_commande_test", { restaurant: restaurantId });
  if (error) return messageErreur(error);
  revalidatePath(`/app/${slug}`, "layout");
  return {
    ok: true,
    message: `Commande de test n° ${numeroCommande(data as NumeroDeCommande)} envoyée : vérifiez la cuisine et les tickets.`,
  };
}

export async function mettreEnService(slug: string, restaurantId: string): Promise<EtatFormulaire> {
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("terminer_mise_en_service", { restaurant: restaurantId });
  if (error) return messageErreur(error);
  revalidatePath(`/app/${slug}`, "layout");
  return { ok: true, message: "Votre restaurant est en service. Bon service !" };
}

"use server";

import { redirect } from "next/navigation";
import { schemaCodeAppairage } from "@restoeat/shared";
import { erreurSimple, type EtatFormulaire } from "@/lib/formulaire";
import { adresseIp } from "@/lib/requete";
import { creerClientAdmin } from "@/lib/supabase/admin";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { creerCompteAppareil } from "./compte-appareil";

/**
 * Appairage d'un écran (SECURITY.md §3.3) : le code à usage unique est vérifié en base,
 * puis un compte technique limité est créé et connecté sur cet appareil.
 * La clé secrète ne sert qu'ici, après la vérification du code.
 */
export async function appairerAppareil(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const analyse = schemaCodeAppairage.safeParse(formData.get("code") ?? "");
  if (!analyse.success) {
    return erreurSimple("DONNEES_INVALIDES", "Le code compte 8 caractères (lettres et chiffres).");
  }
  const admin = creerClientAdmin();
  const { data, error } = await admin.rpc("utiliser_code_appairage", {
    code: analyse.data,
    origine: (await adresseIp()) ?? "inconnue",
    type_attendu: "ecran",
  });
  const resultat = data as
    | { ok: false; message: string }
    | { ok: true; appareil: string; ancien_utilisateur: string | null }
    | null;
  if (error || !resultat) {
    return erreurSimple("SERVICE_INDISPONIBLE", "Appairage impossible. Réessayez.");
  }
  if (!resultat.ok) return erreurSimple("DONNEES_INVALIDES", resultat.message);

  const compte = await creerCompteAppareil(admin, resultat.appareil, "Écran");
  if (!compte) return erreurSimple("SERVICE_INDISPONIBLE", "Appairage impossible. Réessayez.");
  if (resultat.ancien_utilisateur) {
    // L'appareil précédent de cet écran perd immédiatement sa session.
    await admin.auth.admin.deleteUser(resultat.ancien_utilisateur);
  }

  const supabase = await creerClientServeur();
  await supabase.auth.signOut({ scope: "local" });
  const { error: erreurConnexion } = await supabase.auth.signInWithPassword({
    email: compte.email,
    password: compte.motDePasse,
  });
  if (erreurConnexion) {
    return erreurSimple("SERVICE_INDISPONIBLE", "Appairage impossible. Réessayez.");
  }
  redirect("/ecran");
}

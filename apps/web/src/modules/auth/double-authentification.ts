"use server";

import { redirect } from "next/navigation";
import {
  cheminRedirectionSur,
  schemaCodeDoubleAuthentification,
  type Resultat,
  echec,
  succes,
} from "@restoeat/shared";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";
import {
  donneesFormulaire,
  erreurSimple,
  erreurValidation,
  type EtatFormulaire,
} from "@/lib/formulaire";
import { journaliser } from "@/lib/journal";
import { adresseIp } from "@/lib/requete";
import { creerClientServeur } from "@/lib/supabase/serveur";

export interface ActivationEnCours {
  facteurId: string;
  qrCode: string;
  secret: string;
}

/** Démarre l'activation : génère le QR code à scanner avec une application d'authentification. */
export async function demarrerActivation(): Promise<Resultat<ActivationEnCours>> {
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) return echec("NON_AUTHENTIFIE", "Reconnectez-vous.");
  if (utilisateur.doubleAuthentificationActive) {
    return echec("CONFLIT", "La double authentification est déjà active.");
  }

  const supabase = await creerClientServeur();
  // Supprime une activation commencée mais jamais terminée.
  const { data: facteurs } = await supabase.auth.mfa.listFactors();
  for (const facteur of facteurs?.all ?? []) {
    if (facteur.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: facteur.id });
  }

  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: `Eatresto ${new Date().toISOString().slice(0, 10)}`,
  });
  if (error || !data)
    return echec("SERVICE_INDISPONIBLE", "L'activation n'a pas pu démarrer. Réessayez.");
  return succes({ facteurId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret });
}

export async function confirmerActivation(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const analyse = schemaCodeDoubleAuthentification.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error);
  const facteurId = formData.get("facteurId");
  if (typeof facteurId !== "string" || !facteurId) {
    return erreurSimple("DONNEES_INVALIDES", "Recommencez l'activation.");
  }

  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) redirect("/connexion?suivant=/compte/securite");

  const supabase = await creerClientServeur();
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId: facteurId,
    code: analyse.data.code,
  });
  if (error)
    return erreurSimple(
      "NON_AUTHENTIFIE",
      "Code incorrect. Vérifiez l'heure de votre téléphone et réessayez.",
    );

  await journaliser({
    action: "auth.double_authentification_activee",
    acteurId: utilisateur.id,
    acteurType: utilisateur.roles.includes("super_admin") ? "super_admin" : "utilisateur",
    adresseIp: await adresseIp(),
  });
  redirect(cheminRedirectionSur(formData.get("suivant"), "/compte/securite?message=activee"));
}

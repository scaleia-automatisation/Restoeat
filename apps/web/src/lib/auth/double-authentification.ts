import "server-only";
import { envoyerEmail } from "@/lib/email";
import { creerClientAdmin } from "@/lib/supabase/admin";
import { creerClientServeur } from "@/lib/supabase/serveur";

/** Durée de validité d'un code envoyé par e-mail (la base applique la même : 10 minutes). */
export const DUREE_CODE_MINUTES = 10;

export type EnvoiCode =
  | { ok: true }
  | {
      ok: false;
      raison: "NON_AUTHENTIFIE" | "LIMITE_ATTEINTE" | "SERVICE_INDISPONIBLE";
      message: string;
    };

/** « moussa@gmail.com » devient « m•••a@gmail.com » : on montre où part le code sans l'exposer. */
export function masquerEmail(email: string): string {
  const [nom = "", domaine = ""] = email.split("@");
  if (!domaine) return email;
  const visible = nom.length <= 2 ? nom.slice(0, 1) : `${nom.slice(0, 1)}•••${nom.slice(-1)}`;
  return `${visible}@${domaine}`;
}

/**
 * Crée un code à usage unique pour la session en cours et l'envoie à l'adresse du compte.
 * Le code n'existe en clair que le temps de l'envoi : la base n'en garde que l'empreinte.
 */
export async function envoyerCodeDoubleAuthentification(): Promise<EnvoiCode> {
  const supabase = await creerClientServeur();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const email = typeof claims?.email === "string" ? claims.email : "";
  if (!claims?.sub || !claims.session_id || !email) {
    return { ok: false, raison: "NON_AUTHENTIFIE", message: "Reconnectez-vous." };
  }

  const { data: code, error } = await creerClientAdmin().rpc("creer_code_double_authentification", {
    utilisateur: claims.sub,
    session: claims.session_id,
  });
  if (error) {
    console.error("Création du code de double authentification impossible", { code: error.code });
    return {
      ok: false,
      raison: "SERVICE_INDISPONIBLE",
      message: "Le code n'a pas pu être créé. Réessayez.",
    };
  }
  if (typeof code !== "string") {
    return {
      ok: false,
      raison: "LIMITE_ATTEINTE",
      message: "Un code vient d'être envoyé. Patientez 30 secondes avant d'en demander un autre.",
    };
  }

  const envoi = await envoyerEmail({
    a: email,
    sujet: "Votre connexion à eatresto.com",
    contenu: {
      titre: "Votre connexion à eatresto.com",
      apercu: `Votre code de connexion à eatresto.com, valable ${DUREE_CODE_MINUTES} minutes.`,
      avant: ["Bonjour,", "Voici votre code de connexion à eatresto.com :"],
      code,
      apres: [
        `Il est valable ${DUREE_CODE_MINUTES} minutes et ne sert qu'une fois. Ne le communiquez à personne : l'équipe Eatresto ne vous le demandera jamais.`,
        "Si vous n'êtes pas à l'origine de cette connexion, changez votre mot de passe sans attendre.",
      ],
    },
  });
  if (!envoi.ok) {
    // Le code n'est jamais parti : on l'annule, sinon la page attendrait un e-mail qui
    // n'arrivera pas et bloquerait la demande d'un nouveau code.
    const { error: annulation } = await creerClientAdmin()
      .from("codes_double_authentification")
      .delete()
      .eq("session_id", claims.session_id)
      .is("utilise_le", null);
    if (annulation)
      console.error("Annulation du code non envoyé impossible", { code: annulation.code });
    return { ok: false, raison: "SERVICE_INDISPONIBLE", message: envoi.message };
  }
  return { ok: true };
}

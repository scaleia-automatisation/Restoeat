"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";
import {
  erreurSimple,
  erreurValidation,
  valeursSaisies,
  type EtatFormulaire,
} from "@/lib/formulaire";
import { journaliser } from "@/lib/journal";
import { adresseIp } from "@/lib/requete";
import { creerClientServeur } from "@/lib/supabase/serveur";

const schemaClient = z.object({
  prenom: z.string().trim().max(60, "60 caractères au maximum."),
  nom: z.string().trim().max(60, "60 caractères au maximum."),
  email: z.union([z.literal(""), z.email("Adresse e-mail invalide.").max(254)]),
  preferences: z.string().trim().max(500, "500 caractères au maximum."),
  consentement: z.boolean(),
  profilRemise: z.union([z.literal(""), z.uuid("Profil invalide.")]),
});

function messageBase(code: string | undefined, message: string | undefined, defaut: string) {
  return code === "22023" && message ? `${message}.` : defaut;
}

/** Coordonnées, préférences et consentement marketing (R16.2, R16.3). */
export async function modifierClient(
  slug: string,
  clientId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(
    formData,
    ["prenom", "nom", "email", "preferences", "profilRemise"],
    ["consentement"],
  );
  const analyse = schemaClient.safeParse({
    prenom: formData.get("prenom") ?? "",
    nom: formData.get("nom") ?? "",
    email: String(formData.get("email") ?? "").trim(),
    preferences: formData.get("preferences") ?? "",
    consentement: formData.get("consentement") === "on",
    profilRemise: formData.get("profilRemise") ?? "",
  });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const supabase = await creerClientServeur();
  const { error: erreurFiche } = await supabase.rpc("modifier_client", {
    client: clientId,
    prenom_client: analyse.data.prenom,
    nom_client: analyse.data.nom,
    email_client: analyse.data.email,
    preferences_client: analyse.data.preferences,
    consentement: analyse.data.consentement,
  });
  const { error } = erreurFiche
    ? { error: erreurFiche }
    : await supabase.rpc("definir_profil_client", {
        client: clientId,
        profil: analyse.data.profilRemise || null,
      });
  if (error) {
    return erreurSimple(
      error.code === "42501" ? "ACCES_REFUSE" : "DONNEES_INVALIDES",
      error.code === "42501"
        ? "Vous n'avez pas le droit de gérer les clients."
        : messageBase(error.code, error.message, "Enregistrement impossible. Réessayez."),
      valeurs,
    );
  }
  revalidatePath(`/app/${slug}/clients`, "layout");
  return { ok: true, message: "Fiche client enregistrée." };
}

/** Droit à l'effacement (R16.3) : coordonnées supprimées, montants conservés. Journalisé. */
export async function anonymiserClient(
  slug: string,
  restaurantId: string,
  clientId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  if (formData.get("confirmation") !== "on") {
    return erreurSimple("DONNEES_INVALIDES", "Cochez la case pour confirmer l'anonymisation.");
  }
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) return erreurSimple("NON_AUTHENTIFIE", "Connectez-vous pour continuer.");
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("anonymiser_client", { client: clientId });
  if (error) {
    return erreurSimple(
      error.code === "42501" ? "ACCES_REFUSE" : "SERVICE_INDISPONIBLE",
      error.code === "42501"
        ? "Vous n'avez pas le droit de gérer les clients."
        : "Anonymisation impossible. Réessayez.",
    );
  }
  await journaliser({
    action: "client.anonymise",
    acteurId: utilisateur.id,
    acteurType: "utilisateur",
    restaurantId,
    cibleTable: "clients",
    cibleId: clientId,
    adresseIp: await adresseIp(),
  });
  revalidatePath(`/app/${slug}/clients`, "layout");
  return { ok: true, message: "Client anonymisé." };
}

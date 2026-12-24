"use server";

import { LIBELLES_SUJET_CONTACT, BOITE_PAR_SUJET, schemaMessageContact } from "@restoeat/shared";
import { adresseEatresto, envoyerEmail } from "@/lib/email";
import {
  donneesFormulaire,
  erreurSimple,
  erreurValidation,
  valeursSaisies,
  type EtatFormulaire,
} from "@/lib/formulaire";
import { creerClientServeur } from "@/lib/supabase/serveur";

const CHAMPS = ["sujet", "nom", "email", "telephone", "commande", "message"] as const;

const MERCI = "Merci, votre message est bien envoyé. Nous vous répondons par e-mail au plus vite.";

/**
 * Formulaire de contact : le message part par e-mail vers la boîte qui correspond à son objet
 * (client → bonjour@, restaurant → restaurants@, candidature → recrutement@, commande → commande@),
 * avec l'adresse du visiteur en « Répondre à ».
 */
export async function envoyerMessageContact(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, CHAMPS);
  const analyse = schemaMessageContact.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const m = analyse.data;
  // Champ piège rempli : on répond comme si tout allait bien, sans rien envoyer.
  if (m.site.trim() !== "") return { ok: true, message: MERCI };

  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("noter_envoi_contact", { email: m.email, sujet: m.sujet });
  if (error) {
    if (error.code === "54000") return erreurSimple("LIMITE_ATTEINTE", error.message, valeurs);
    if (error.code === "22023") return erreurSimple("DONNEES_INVALIDES", error.message, valeurs);
    return erreurSimple("SERVICE_INDISPONIBLE", "Envoi impossible. Réessayez.", valeurs);
  }

  const boite = BOITE_PAR_SUJET[m.sujet];
  const envoi = await envoyerEmail({
    a: adresseEatresto(boite),
    repondreA: m.email,
    sujet: `[${LIBELLES_SUJET_CONTACT[m.sujet]}] ${m.nom}${m.commande ? ` · commande ${m.commande}` : ""}`,
    contenu: {
      titre: `Nouveau message : ${LIBELLES_SUJET_CONTACT[m.sujet]}`,
      avant: ["Message reçu depuis le formulaire de contact d'eatresto.com."],
      preformate: [
        `Nom : ${m.nom}`,
        `E-mail : ${m.email}`,
        m.telephone ? `Téléphone : ${m.telephone}` : null,
        m.commande ? `Commande : ${m.commande}` : null,
        "",
        m.message,
      ]
        .filter((ligne) => ligne !== null)
        .join("\n"),
      apres: ["Répondez directement à cet e-mail pour écrire à l'expéditeur."],
    },
  });
  if (!envoi.ok) {
    return erreurSimple(
      "SERVICE_INDISPONIBLE",
      `Votre message n'a pas pu partir. Écrivez-nous directement à ${adresseEatresto(boite)}.`,
      valeurs,
    );
  }
  return { ok: true, message: MERCI };
}

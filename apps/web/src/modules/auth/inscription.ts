"use server";

import { redirect } from "next/navigation";
import {
  type Resultat,
  cheminRedirectionSur,
  echec,
  schemaCodeInscription,
  schemaDemandeInscription,
  schemaNouveauMotDePasse,
  succes,
  telephoneComplet,
  VERSION_CGU,
} from "@restoeat/shared";
import {
  envoyerCodeInscription,
  lireDemande,
  lireIdentifiantDemande,
  lireSuivantDemande,
  memoriserDemande,
  oublierDemande,
} from "@/lib/auth/inscription";
import { connexionBloquee, enregistrerTentative } from "@/lib/auth/limitation";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";
import {
  donneesFormulaire,
  erreurSimple,
  erreurValidation,
  valeursSaisies,
  type EtatFormulaire,
} from "@/lib/formulaire";
import { journaliser } from "@/lib/journal";
import { adresseIp } from "@/lib/requete";
import { creerClientAdmin } from "@/lib/supabase/admin";
import { creerClientServeur } from "@/lib/supabase/serveur";

/** Après l'inscription, le client arrive sur l'accueil des restaurants ; le restaurateur sur /app. */
function destination(valeur: unknown): string {
  return cheminRedirectionSur(valeur, "/");
}

function typeCompte(suivant: string): "client" | "personnel" {
  return suivant === "/app" || suivant.startsWith("/app/") ? "personnel" : "client";
}

// -----------------------------------------------------------------------------
// Étape 1 : identité, téléphone, e-mail → code envoyé par e-mail
// -----------------------------------------------------------------------------
export async function demanderInscription(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(
    formData,
    ["prenom", "nom", "pays", "telephone", "email"],
    ["cgu"],
  );
  const analyse = schemaDemandeInscription.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const { prenom, nom, pays, telephone, email } = analyse.data;
  const suivant = destination(formData.get("suivant"));

  const ip = await adresseIp();
  const cle = `inscription:${email}`;
  if (await connexionBloquee(cle, ip)) {
    return erreurSimple("LIMITE_ATTEINTE", "Trop de demandes. Réessayez dans 15 minutes.", valeurs);
  }
  // Compté comme « échec » pour limiter le nombre de demandes par adresse. Sans adresse IP :
  // une demande n'est pas une erreur de connexion et ne doit pas bloquer les autres personnes
  // qui partagent la même connexion (wifi du restaurant, opérateur mobile).
  await enregistrerTentative(cle, null, false);

  const envoi = await envoyerCodeInscription({
    email,
    prenom,
    nom,
    telephone: telephoneComplet(pays, telephone),
    type: typeCompte(suivant),
    cguVersion: VERSION_CGU,
  });
  if (!envoi.ok) return erreurSimple(envoi.raison, envoi.message, valeurs);

  await memoriserDemande(envoi.id, suivant);
  redirect("/inscription/code");
}

// -----------------------------------------------------------------------------
// Étape 2 : code reçu par e-mail → compte créé et connecté
// -----------------------------------------------------------------------------
export async function renvoyerCodeInscription(): Promise<Resultat<{ envoye: true }>> {
  const id = await lireIdentifiantDemande();
  const demande = id ? await lireDemande(id) : null;
  if (!demande) return echec("INTROUVABLE", "Cette demande a expiré. Recommencez l'inscription.");

  const ip = await adresseIp();
  const cle = `inscription:${demande.email}`;
  if (await connexionBloquee(cle, ip)) {
    return echec("LIMITE_ATTEINTE", "Trop de demandes. Réessayez dans 15 minutes.");
  }
  await enregistrerTentative(cle, null, false);

  const envoi = await envoyerCodeInscription({
    email: demande.email,
    prenom: demande.prenom,
    nom: demande.nom,
    telephone: demande.telephone,
    type: demande.type,
    cguVersion: demande.cgu_version,
    id: demande.id,
  });
  if (!envoi.ok) return echec(envoi.raison, envoi.message);
  return succes({ envoye: true });
}

export async function validerCodeInscription(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const analyse = schemaCodeInscription.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error);

  const id = await lireIdentifiantDemande();
  if (!id) redirect("/inscription?message=demande-expiree");

  const ip = await adresseIp();
  const cle = `code-inscription:${id}`;
  if (await connexionBloquee(cle, ip)) {
    return erreurSimple("LIMITE_ATTEINTE", "Trop de codes incorrects. Réessayez dans 15 minutes.");
  }

  const admin = creerClientAdmin();
  const { data, error } = await admin.rpc("valider_code_inscription", {
    demande: id,
    code_saisi: analyse.data.code,
  });
  if (error) {
    console.error("Validation du code d'inscription impossible", { code: error.code });
    return erreurSimple("SERVICE_INDISPONIBLE", "Le code n'a pas pu être vérifié. Réessayez.");
  }
  const resultat = data as {
    statut: string;
    email?: string;
    prenom?: string;
    nom?: string;
    telephone?: string;
    type?: string;
    cgu_version?: string | null;
  };
  if (resultat.statut !== "ok" || !resultat.email) {
    await enregistrerTentative(cle, ip, false);
    const messages: Record<string, string> = {
      incorrect: "Code incorrect. Vérifiez le dernier e-mail reçu et réessayez.",
      expire: "Ce code a expiré. Demandez-en un nouveau.",
      bloque: "Trop d'essais pour ce code. Demandez-en un nouveau.",
      aucun_code: "Cette demande a expiré. Recommencez l'inscription.",
    };
    return erreurSimple(
      "NON_AUTHENTIFIE",
      messages[resultat.statut] ?? "Code incorrect. Demandez-en un nouveau.",
    );
  }
  await enregistrerTentative(cle, ip, true);

  // L'adresse est prouvée par le code : le compte est créé confirmé, sans mot de passe pour l'instant.
  const { data: cree, error: erreurCreation } = await admin.auth.admin.createUser({
    email: resultat.email,
    email_confirm: true,
    user_metadata: {
      prenom: resultat.prenom,
      nom: resultat.nom,
      telephone: resultat.telephone,
      type: resultat.type,
      cgu_version: resultat.cgu_version,
    },
    app_metadata: { mot_de_passe_a_choisir: true },
  });
  if (erreurCreation || !cree.user) {
    if (erreurCreation?.code === "email_exists") {
      await oublierDemande();
      return erreurSimple(
        "CONFLIT",
        "Un compte existe déjà avec cette adresse. Connectez-vous ou utilisez « Mot de passe oublié ».",
      );
    }
    console.error("Création du compte impossible", { code: erreurCreation?.code });
    return erreurSimple("SERVICE_INDISPONIBLE", "Le compte n'a pas pu être créé. Réessayez.");
  }

  // Ouverture de la session sur ce navigateur : lien à usage unique généré côté serveur
  // (aucun e-mail n'est envoyé) puis vérifié aussitôt, ce qui pose les cookies de session.
  const { data: lien, error: erreurLien } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: resultat.email,
  });
  const supabase = await creerClientServeur();
  const { error: erreurSession } = lien?.properties?.hashed_token
    ? await supabase.auth.verifyOtp({ token_hash: lien.properties.hashed_token, type: "magiclink" })
    : { error: erreurLien };
  const suivant = destination(await lireSuivantDemande());
  await oublierDemande();

  await journaliser({
    action: "auth.inscription",
    acteurId: cree.user.id,
    acteurType: "utilisateur",
    details: { type: resultat.type },
    adresseIp: ip,
  });

  if (erreurSession) {
    console.error("Ouverture de session après inscription impossible", {
      code: erreurSession.code,
    });
    // Le compte existe et l'adresse est confirmée : le client choisira son mot de passe
    // par « Mot de passe oublié ».
    redirect("/mot-de-passe-oublie?message=compte-cree");
  }
  redirect(`/inscription/mot-de-passe?suivant=${encodeURIComponent(suivant)}`);
}

// -----------------------------------------------------------------------------
// Étape 3 : « Choisis ton mot de passe » → accueil, déjà connecté
// -----------------------------------------------------------------------------
export async function choisirMotDePasse(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const analyse = schemaNouveauMotDePasse.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error);
  const suivant = destination(formData.get("suivant"));

  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) redirect(`/connexion?suivant=${encodeURIComponent(suivant)}`);

  const supabase = await creerClientServeur();
  const { error } = await supabase.auth.updateUser({ password: analyse.data.motDePasse });
  if (error) {
    if (error.code === "weak_password") {
      return erreurSimple(
        "DONNEES_INVALIDES",
        "Ce mot de passe est trop simple. Choisissez-en un autre.",
      );
    }
    console.error("Choix du mot de passe impossible", { code: error.code });
    return erreurSimple(
      "SERVICE_INDISPONIBLE",
      "Le mot de passe n'a pas pu être enregistré. Réessayez.",
    );
  }
  await creerClientAdmin().auth.admin.updateUserById(utilisateur.id, {
    app_metadata: { mot_de_passe_a_choisir: false },
  });
  redirect(suivant);
}

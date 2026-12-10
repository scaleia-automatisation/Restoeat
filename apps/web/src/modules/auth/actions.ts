"use server";

import { redirect } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import {
  cheminRedirectionSur,
  estEmail,
  schemaChangementMotDePasse,
  schemaCodeDoubleAuthentification,
  schemaConnexion,
  schemaInscription,
  VERSION_CGU,
  schemaMotDePasseOublie,
  schemaNouveauMotDePasse,
  schemaProfil,
} from "@restoeat/shared";
import { connexionBloquee, enregistrerTentative } from "@/lib/auth/limitation";
import { envoyerCodeDoubleAuthentification } from "@/lib/auth/double-authentification";
import {
  accueilApresConnexion,
  doubleAuthentificationRequise,
  obtenirUtilisateur,
} from "@/lib/auth/utilisateur";
import { lireEnvPublic } from "@/lib/env";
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

const MESSAGE_IDENTIFIANTS_INCORRECTS = "Identifiant ou mot de passe incorrect.";

// -----------------------------------------------------------------------------
// Connexion
// -----------------------------------------------------------------------------
export async function seConnecter(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["identifiant"]);
  const analyse = schemaConnexion.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const { identifiant, motDePasse } = analyse.data;
  const ip = await adresseIp();

  if (await connexionBloquee(identifiant, ip)) {
    return erreurSimple(
      "LIMITE_ATTEINTE",
      "Trop de tentatives de connexion. Réessayez dans 15 minutes.",
      valeurs,
    );
  }

  // Un identifiant (employé sans e-mail) est converti en e-mail de connexion côté serveur.
  let email: string | null = identifiant;
  if (!estEmail(identifiant)) {
    const { data } = await creerClientAdmin().rpc("email_pour_identifiant", {
      identifiant_saisi: identifiant,
    });
    email = typeof data === "string" ? data : null;
  }

  if (!email) {
    await enregistrerTentative(identifiant, ip, false);
    return erreurSimple("NON_AUTHENTIFIE", MESSAGE_IDENTIFIANTS_INCORRECTS, valeurs);
  }

  const supabase = await creerClientServeur();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: motDePasse });
  if (error || !data.user) {
    await enregistrerTentative(identifiant, ip, false);
    if (error?.code === "email_not_confirmed") {
      return erreurSimple(
        "NON_AUTHENTIFIE",
        "Votre adresse e-mail n'est pas encore confirmée. Cliquez sur le lien reçu par e-mail.",
        valeurs,
      );
    }
    return erreurSimple("NON_AUTHENTIFIE", MESSAGE_IDENTIFIANTS_INCORRECTS, valeurs);
  }
  await enregistrerTentative(identifiant, ip, true);

  const { data: rolesData } = await supabase
    .from("utilisateurs_roles")
    .select("role")
    .eq("utilisateur_id", data.user.id);
  const roles = (rolesData ?? []).map((ligne: { role: string }) => ligne.role);
  const suivant = cheminRedirectionSur(formData.get("suivant"), accueilApresConnexion({ roles }));

  if (doubleAuthentificationRequise(roles)) {
    // Le code part tout de suite ; s'il n'a pas pu partir, la page propose d'en demander un.
    const envoi = await envoyerCodeDoubleAuthentification();
    if (!envoi.ok)
      console.error("Envoi du code de double authentification impossible", envoi.raison);
    redirect(`/connexion/double-authentification?suivant=${encodeURIComponent(suivant)}`);
  }
  redirect(suivant);
}

// -----------------------------------------------------------------------------
// Double authentification à la connexion
// -----------------------------------------------------------------------------
export async function verifierDoubleAuthentification(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const analyse = schemaCodeDoubleAuthentification.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error);

  const supabase = await creerClientServeur();
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) redirect("/connexion");

  const ip = await adresseIp();
  const cle = `mfa:${utilisateur.id}`;
  if (await connexionBloquee(cle, ip)) {
    return erreurSimple("LIMITE_ATTEINTE", "Trop de codes incorrects. Réessayez dans 15 minutes.");
  }

  // La base compare l'empreinte, compte les essais et valide la session en cours.
  const { data: resultat, error } = await supabase.rpc("valider_code_double_authentification", {
    code_saisi: analyse.data.code,
  });
  if (error) {
    console.error("Validation du code impossible", { code: error.code });
    return erreurSimple("SERVICE_INDISPONIBLE", "Le code n'a pas pu être vérifié. Réessayez.");
  }
  if (resultat !== "ok") {
    await enregistrerTentative(cle, ip, false);
    const messages: Record<string, string> = {
      incorrect: "Code incorrect. Vérifiez le dernier e-mail reçu et réessayez.",
      expire: "Ce code a expiré. Demandez-en un nouveau.",
      bloque: "Trop d'essais pour ce code. Demandez-en un nouveau.",
      aucun_code: "Aucun code en cours. Demandez-en un nouveau.",
    };
    return erreurSimple(
      "NON_AUTHENTIFIE",
      messages[String(resultat)] ?? "Code incorrect. Demandez-en un nouveau.",
    );
  }
  await enregistrerTentative(cle, ip, true);

  if (utilisateur.roles.includes("super_admin")) {
    await journaliser({
      action: "auth.connexion_super_admin",
      acteurId: utilisateur.id,
      acteurType: "super_admin",
      adresseIp: ip,
    });
  }
  redirect(cheminRedirectionSur(formData.get("suivant"), accueilApresConnexion(utilisateur)));
}

// -----------------------------------------------------------------------------
// Inscription
// -----------------------------------------------------------------------------
export async function sInscrire(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["prenom", "nom", "email", "cgu"]);
  const analyse = schemaInscription.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const { prenom, nom, email, motDePasse } = analyse.data;

  const supabase = await creerClientServeur();
  const { error } = await supabase.auth.signUp({
    email,
    password: motDePasse,
    options: {
      // La version des CGU acceptée est enregistrée sur le profil (B25).
      data: { prenom, nom, cgu_version: VERSION_CGU },
      emailRedirectTo: `${lireEnvPublic().NEXT_PUBLIC_APP_URL}/connexion`,
    },
  });

  if (error) {
    if (error.code === "weak_password") {
      return erreurSimple(
        "DONNEES_INVALIDES",
        "Ce mot de passe est trop simple. Choisissez-en un autre.",
        valeurs,
      );
    }
    if (error.code === "over_email_send_rate_limit" || error.status === 429) {
      return erreurSimple(
        "LIMITE_ATTEINTE",
        "Trop de demandes. Réessayez dans quelques minutes.",
        valeurs,
      );
    }
    console.error("Inscription impossible", { code: error.code });
    return erreurSimple(
      "SERVICE_INDISPONIBLE",
      "L'inscription n'a pas abouti. Réessayez.",
      valeurs,
    );
  }

  // Même message si l'adresse existe déjà : on ne révèle pas quels e-mails sont inscrits.
  return {
    ok: true,
    message: `Un e-mail de confirmation a été envoyé à ${email}. Cliquez sur le lien qu'il contient pour activer votre compte.`,
  };
}

// -----------------------------------------------------------------------------
// Mot de passe oublié
// -----------------------------------------------------------------------------
export async function demanderReinitialisation(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["email"]);
  const analyse = schemaMotDePasseOublie.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);

  const ip = await adresseIp();
  const cle = `reinitialisation:${analyse.data.email}`;
  if (await connexionBloquee(cle, ip)) {
    return erreurSimple("LIMITE_ATTEINTE", "Trop de demandes. Réessayez dans 15 minutes.", valeurs);
  }
  // Compté comme « échec » pour limiter le nombre de demandes par adresse.
  await enregistrerTentative(cle, ip, false);

  const supabase = await creerClientServeur();
  const { error } = await supabase.auth.resetPasswordForEmail(analyse.data.email);
  if (error && error.status !== 429)
    console.error("Réinitialisation impossible", { code: error.code });

  return {
    ok: true,
    message:
      "Si un compte existe avec cette adresse, un e-mail vient d'être envoyé avec un lien pour choisir un nouveau mot de passe.",
  };
}

export async function definirNouveauMotDePasse(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const analyse = schemaNouveauMotDePasse.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error);

  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) {
    return erreurSimple(
      "NON_AUTHENTIFIE",
      "Le lien a expiré. Refaites une demande de réinitialisation.",
    );
  }
  const supabase = await creerClientServeur();
  const { error } = await supabase.auth.updateUser({ password: analyse.data.motDePasse });
  if (error) {
    if (error.code === "same_password") {
      return erreurSimple("DONNEES_INVALIDES", "Choisissez un mot de passe différent de l'ancien.");
    }
    return erreurSimple(
      "SERVICE_INDISPONIBLE",
      "Le mot de passe n'a pas pu être changé. Réessayez.",
    );
  }
  await journaliser({
    action: "auth.mot_de_passe_reinitialise",
    acteurId: utilisateur.id,
    acteurType: "utilisateur",
    adresseIp: await adresseIp(),
  });
  // Les autres sessions sont fermées : seul cet appareil reste connecté.
  await supabase.auth.signOut({ scope: "others" });
  // Après une invitation, la personne continue vers ses invitations (/app).
  redirect(cheminRedirectionSur(formData.get("suivant"), "/compte?message=mot-de-passe-modifie"));
}

// -----------------------------------------------------------------------------
// Compte
// -----------------------------------------------------------------------------
export async function modifierProfil(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["prenom", "nom", "telephone"]);
  const analyse = schemaProfil.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);

  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) redirect("/connexion?suivant=/compte");

  const supabase = await creerClientServeur();
  const { error } = await supabase
    .from("utilisateurs")
    .update({
      prenom: analyse.data.prenom,
      nom: analyse.data.nom,
      telephone: analyse.data.telephone,
    })
    .eq("id", utilisateur.id);
  if (error)
    return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Réessayez.", valeurs);
  return { ok: true, message: "Profil enregistré.", valeurs };
}

export async function changerMotDePasse(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const analyse = schemaChangementMotDePasse.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error);

  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur?.email) redirect("/connexion?suivant=/compte");

  const ip = await adresseIp();
  const cle = `changement:${utilisateur.id}`;
  if (await connexionBloquee(cle, ip)) {
    return erreurSimple("LIMITE_ATTEINTE", "Trop de tentatives. Réessayez dans 15 minutes.");
  }

  // Vérifie le mot de passe actuel sans toucher à la session en cours.
  const verification = creerClientVerification();
  const { error: erreurVerification } = await verification.auth.signInWithPassword({
    email: utilisateur.email,
    password: analyse.data.motDePasseActuel,
  });
  if (erreurVerification) {
    await enregistrerTentative(cle, ip, false);
    return erreurSimple("NON_AUTHENTIFIE", "Le mot de passe actuel est incorrect.");
  }
  await verification.auth.signOut({ scope: "local" });

  const supabase = await creerClientServeur();
  const { error } = await supabase.auth.updateUser({ password: analyse.data.motDePasse });
  if (error) {
    if (error.code === "same_password") {
      return erreurSimple("DONNEES_INVALIDES", "Choisissez un mot de passe différent de l'ancien.");
    }
    return erreurSimple(
      "SERVICE_INDISPONIBLE",
      "Le mot de passe n'a pas pu être changé. Réessayez.",
    );
  }
  await journaliser({
    action: "auth.mot_de_passe_modifie",
    acteurId: utilisateur.id,
    acteurType: "utilisateur",
    adresseIp: ip,
  });
  return { ok: true, message: "Mot de passe modifié." };
}

export async function seDeconnecter(): Promise<void> {
  const supabase = await creerClientServeur();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/connexion?message=deconnecte");
}

/** Abandonne une connexion inachevée (code non reçu, autre compte) et revient à la connexion. */
export async function changerDeCompte(formData: FormData): Promise<void> {
  const supabase = await creerClientServeur();
  await supabase.auth.signOut({ scope: "local" });
  const destination = cheminRedirectionSur(formData.get("suivant"), "");
  redirect(destination ? `/connexion?suivant=${encodeURIComponent(destination)}` : "/connexion");
}

export async function seDeconnecterPartout(): Promise<void> {
  const supabase = await creerClientServeur();
  await supabase.auth.signOut({ scope: "global" });
  redirect("/connexion?message=deconnecte-partout");
}

// Client sans cookies, utilisé uniquement pour vérifier un mot de passe.
function creerClientVerification() {
  const env = lireEnvPublic();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

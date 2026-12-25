"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  emailTechnique,
  schemaChangementRole,
  schemaCodePin,
  schemaCompteIdentifiant,
  schemaInvitationEmploye,
  schemaPermissionsEmploye,
  schemaRolePersonnalise,
} from "@restoeat/shared";
import { estSuperAdmin, obtenirUtilisateur } from "@/lib/auth/utilisateur";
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
import { monAccesSupport } from "@/modules/restaurants/requetes";

/** Traduit les refus de la base de données en messages compréhensibles. */
function messageRefus(message: string | undefined, defaut: string): string {
  if (!message) return defaut;
  if (message.includes("supérieur au vôtre") || message.includes("rang supérieur"))
    return "Vous ne pouvez pas agir sur un rôle plus élevé que le vôtre.";
  if (message.includes("au moins un propriétaire"))
    return "Le restaurant doit garder au moins un propriétaire.";
  if (message.includes("formule Premium"))
    return "Les rôles et permissions personnalisés sont réservés à la formule Premium.";
  if (message.includes("permission que vous n'avez pas"))
    return "Vous ne pouvez pas donner une permission que vous n'avez pas.";
  if (message.includes("déjà partie de l'équipe"))
    return "Cette personne fait déjà partie de l'équipe.";
  if (message.includes("encore attribué"))
    return "Ce rôle est encore attribué : changez d'abord le rôle des personnes concernées.";
  if (message.includes("gérer l'équipe")) return "Vous n'avez pas le droit de gérer l'équipe.";
  if (message.includes("autre adresse"))
    return "Cette invitation a été envoyée à une autre adresse e-mail que celle de votre compte.";
  if (message.includes("invalide ou expirée")) return "Cette invitation n'est plus valable.";
  return defaut;
}

async function cheminEquipe(restaurantId: string): Promise<string | null> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("restaurants")
    .select("slug")
    .eq("id", restaurantId)
    .maybeSingle();
  return data ? `/app/${data.slug}/equipe` : null;
}

async function exigerConnexion() {
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) redirect("/connexion?suivant=/app");
  return utilisateur;
}

/**
 * Invite une personne par e-mail. Si elle n'a pas encore de compte, Supabase lui envoie
 * un e-mail d'invitation ; sinon l'invitation l'attend dans son espace. Dans tous les cas,
 * le lien est affiché une fois pour pouvoir le transmettre (WhatsApp, SMS).
 */
export async function inviterEmploye(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["email", "roleId"]);
  const analyse = schemaInvitationEmploye.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  await exigerConnexion();

  const supabase = await creerClientServeur();
  const { data: jeton, error } = await supabase.rpc("inviter_employe", {
    restaurant: restaurantId,
    email_invite: analyse.data.email,
    role: analyse.data.roleId,
  });
  if (error || typeof jeton !== "string") {
    return erreurSimple(
      "ACCES_REFUSE",
      messageRefus(error?.message, "Invitation impossible. Réessayez."),
      valeurs,
    );
  }

  const urlApp = lireEnvPublic().NEXT_PUBLIC_APP_URL;
  const lien = `${urlApp}/invitation/${jeton}`;
  // Nouvelle adresse : e-mail d'invitation de Supabase (lien de création du mot de passe).
  // Le modèle d'e-mail « invite » mène à la création du mot de passe puis à /app.
  const { error: erreurEnvoi } = await creerClientAdmin().auth.admin.inviteUserByEmail(
    analyse.data.email,
  );
  const message = erreurEnvoi
    ? "Invitation créée. Cette personne a déjà un compte : elle la verra en se connectant."
    : "Invitation envoyée par e-mail.";

  const chemin = await cheminEquipe(restaurantId);
  if (chemin) revalidatePath(chemin);
  return { ok: true, message, valeurs: { lien } };
}

export async function annulerInvitation(restaurantId: string, invitationId: string) {
  await exigerConnexion();
  const supabase = await creerClientServeur();
  await supabase.rpc("annuler_invitation", { invitation: invitationId });
  const chemin = await cheminEquipe(restaurantId);
  if (chemin) revalidatePath(chemin);
}

/** Accepte une invitation depuis le lien reçu. */
export async function accepterInvitationParJeton(jeton: string): Promise<EtatFormulaire> {
  await exigerConnexion();
  if (!/^[0-9a-f]{64}$/.test(jeton))
    return erreurSimple("INTROUVABLE", "Cette invitation n'est plus valable.");
  const supabase = await creerClientServeur();
  const { data: slug, error } = await supabase.rpc("accepter_invitation", { jeton });
  if (error || typeof slug !== "string") {
    return erreurSimple(
      "ACCES_REFUSE",
      messageRefus(error?.message, "Impossible de rejoindre l'équipe."),
    );
  }
  revalidatePath("/app", "layout");
  redirect(`/app/${slug}`);
}

/** Accepte une invitation affichée dans l'espace connecté. */
export async function accepterInvitation(invitationId: string): Promise<EtatFormulaire> {
  await exigerConnexion();
  const supabase = await creerClientServeur();
  const { data: slug, error } = await supabase.rpc("accepter_invitation", {
    invitation: invitationId,
  });
  if (error || typeof slug !== "string") {
    return erreurSimple(
      "ACCES_REFUSE",
      messageRefus(error?.message, "Impossible de rejoindre l'équipe."),
    );
  }
  revalidatePath("/app", "layout");
  redirect(`/app/${slug}`);
}

/**
 * Crée le compte d'un employé sans e-mail : il se connecte avec un identifiant et un mot de passe.
 * La base vérifie d'abord que l'utilisateur connecté a le droit d'attribuer ce rôle.
 */
export async function creerCompteIdentifiant(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["prenom", "nom", "identifiant", "roleId"]);
  const analyse = schemaCompteIdentifiant.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const utilisateur = await exigerConnexion();
  const { prenom, nom, identifiant, motDePasse, roleId, codeEmploye } = analyse.data;

  const supabase = await creerClientServeur();
  const { error: refus } = await supabase.rpc("verifier_attribution_role", {
    restaurant: restaurantId,
    role: roleId,
  });
  if (refus) {
    return erreurSimple(
      "ACCES_REFUSE",
      messageRefus(refus.message, "Création impossible."),
      valeurs,
    );
  }

  const admin = creerClientAdmin();
  const { data: existant } = await admin
    .from("utilisateurs")
    .select("id")
    .eq("identifiant", identifiant)
    .maybeSingle();
  const identifiantPris = () =>
    ({
      ok: false,
      erreur: {
        code: "DONNEES_INVALIDES",
        message: "Certaines informations sont à corriger.",
        champs: { identifiant: "Cet identifiant est déjà pris. Choisissez-en un autre." },
      },
      valeurs,
    }) satisfies EtatFormulaire;
  if (existant) return identifiantPris();

  const { data: cree, error: erreurCreation } = await admin.auth.admin.createUser({
    email: emailTechnique(identifiant),
    password: motDePasse,
    email_confirm: true,
    user_metadata: { prenom, nom },
  });
  if (erreurCreation || !cree.user) {
    if (erreurCreation?.code === "email_exists") return identifiantPris();
    if (erreurCreation?.code === "weak_password") {
      return erreurSimple("DONNEES_INVALIDES", "Ce mot de passe est trop simple.", valeurs);
    }
    return erreurSimple("SERVICE_INDISPONIBLE", "Création impossible. Réessayez.", valeurs);
  }

  const nouvelId = cree.user.id;
  const { error: erreurIdentifiant } = await admin
    .from("utilisateurs")
    .update({ identifiant })
    .eq("id", nouvelId);
  const { data: employe, error: erreurEmploye } = erreurIdentifiant
    ? { data: null, error: erreurIdentifiant }
    : await admin
        .from("employes")
        .insert({ restaurant_id: restaurantId, utilisateur_id: nouvelId, role_id: roleId })
        .select("id")
        .single();
  if (erreurIdentifiant || erreurEmploye || !employe) {
    // Rien ne doit rester à moitié créé.
    await admin.auth.admin.deleteUser(nouvelId);
    if (erreurIdentifiant?.code === "23505") return identifiantPris();
    return erreurSimple("SERVICE_INDISPONIBLE", "Création impossible. Réessayez.", valeurs);
  }

  const support = estSuperAdmin(utilisateur) ? await monAccesSupport(restaurantId) : null;
  await journaliser({
    action: "equipe.compte_identifiant_cree",
    acteurId: utilisateur.id,
    acteurType: support ? "support" : "utilisateur",
    accesSupportId: support?.id ?? null,
    restaurantId,
    cibleTable: "employes",
    cibleId: employe.id,
    details: { identifiant, role: roleId },
    adresseIp: await adresseIp(),
  });
  let avertissement = "";
  if (codeEmploye) {
    const { error: erreurCode } = await supabase.rpc("attribuer_code_employe", {
      employe: employe.id,
      code: codeEmploye,
    });
    if (erreurCode) {
      avertissement = ` Le code employé n'a pas été enregistré (${
        erreurCode.code === "22023" ? erreurCode.message : "erreur"
      }) : attribuez-le depuis la liste.`;
    }
  }
  const chemin = await cheminEquipe(restaurantId);
  if (chemin) revalidatePath(chemin);
  return {
    ok: true,
    message: `Compte créé. ${prenom} se connecte avec l'identifiant « ${identifiant} » et le mot de passe choisi.${avertissement}`,
  };
}

export async function changerRoleEmploye(
  restaurantId: string,
  employeId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const analyse = schemaChangementRole.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error);
  await exigerConnexion();
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("changer_role_employe", {
    employe: employeId,
    role: analyse.data.roleId,
  });
  if (error)
    return erreurSimple("ACCES_REFUSE", messageRefus(error.message, "Changement impossible."));
  const chemin = await cheminEquipe(restaurantId);
  if (chemin) revalidatePath(chemin);
  return { ok: true, message: "Rôle modifié : ses permissions sont appliquées." };
}

export async function retirerEmploye(
  restaurantId: string,
  employeId: string,
): Promise<EtatFormulaire> {
  await exigerConnexion();
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("retirer_employe", { employe: employeId });
  if (error)
    return erreurSimple("ACCES_REFUSE", messageRefus(error.message, "Retrait impossible."));
  const chemin = await cheminEquipe(restaurantId);
  if (chemin) revalidatePath(chemin);
  return { ok: true, message: "La personne a été retirée de l'équipe. Son accès est coupé." };
}

export async function enregistrerRolePersonnalise(
  restaurantId: string,
  roleId: string | null,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["nom"]);
  const analyse = schemaRolePersonnalise.safeParse({
    nom: formData.get("nom"),
    permissions: formData.getAll("permissions"),
  });
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  await exigerConnexion();
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("enregistrer_role", {
    restaurant: restaurantId,
    nom_role: analyse.data.nom,
    liste_permissions: analyse.data.permissions,
    role: roleId,
  });
  if (error) {
    return erreurSimple(
      "ACCES_REFUSE",
      messageRefus(error.message, "Enregistrement impossible."),
      valeurs,
    );
  }
  const chemin = await cheminEquipe(restaurantId);
  if (chemin) revalidatePath(chemin);
  const nombre = analyse.data.permissions.length;
  return {
    ok: true,
    message: `${roleId ? "Rôle enregistré" : "Rôle créé"} avec ${nombre} permission${nombre > 1 ? "s" : ""}.`,
  };
}

export async function supprimerRolePersonnalise(
  restaurantId: string,
  roleId: string,
): Promise<EtatFormulaire> {
  await exigerConnexion();
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("supprimer_role", { role: roleId });
  if (error)
    return erreurSimple("ACCES_REFUSE", messageRefus(error.message, "Suppression impossible."));
  const chemin = await cheminEquipe(restaurantId);
  if (chemin) revalidatePath(chemin);
  return { ok: true, message: "Rôle supprimé." };
}

/** Enregistre en une fois toutes les cases cochées et décochées d'un employé (Premium). */
export async function definirPermissionsEmploye(
  restaurantId: string,
  employeId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const analyse = schemaPermissionsEmploye.safeParse({
    affichees: formData.getAll("affichees"),
    permissions: formData.getAll("permissions"),
  });
  if (!analyse.success) return erreurSimple("DONNEES_INVALIDES", "Choix invalide.");
  await exigerConnexion();
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("definir_permissions_employe", {
    employe: employeId,
    cochees: analyse.data.cochees,
    decochees: analyse.data.decochees,
  });
  if (error)
    return erreurSimple("ACCES_REFUSE", messageRefus(error.message, "Modification impossible."));
  const chemin = await cheminEquipe(restaurantId);
  if (chemin) revalidatePath(chemin);
  return { ok: true, message: "Permissions enregistrées." };
}

/** L'employé choisit son code PIN pour un restaurant (changement rapide sur tablette partagée). */
export async function definirMonCodePin(
  restaurantId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const analyse = schemaCodePin.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error);
  await exigerConnexion();
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("definir_mon_code_pin", {
    restaurant: restaurantId,
    code_pin: analyse.data.codePin,
  });
  if (error) {
    return erreurSimple(
      "SERVICE_INDISPONIBLE",
      error.code === "22023" ? error.message : "Enregistrement impossible. Réessayez.",
    );
  }
  revalidatePath("/compte");
  return { ok: true, message: "Code PIN enregistré." };
}

/** Le responsable attribue (ou change) le code à chiffres d'un employé, unique dans le restaurant. */
export async function attribuerCodeEmploye(
  restaurantId: string,
  employeId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const analyse = schemaCodePin.safeParse({ codePin: formData.get("code") });
  if (!analyse.success) {
    return erreurSimple("DONNEES_INVALIDES", "Le code contient 4 à 6 chiffres.");
  }
  await exigerConnexion();
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("attribuer_code_employe", {
    employe: employeId,
    code: analyse.data.codePin,
  });
  if (error) {
    return erreurSimple(
      error.code === "42501" ? "ACCES_REFUSE" : "DONNEES_INVALIDES",
      ["22023", "42501"].includes(error.code ?? "") ? error.message : "Enregistrement impossible.",
    );
  }
  const chemin = await cheminEquipe(restaurantId);
  if (chemin) revalidatePath(chemin);
  return { ok: true, message: "Code enregistré." };
}

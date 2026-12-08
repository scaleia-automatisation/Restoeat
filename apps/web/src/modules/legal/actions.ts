"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  schemaDemandeRgpd,
  schemaSuppressionCompte,
  schemaTraitementDemandeRgpd,
  VERSION_CGU,
} from "@restoeat/shared";
import { superAdminVerifie } from "@/lib/auth/super-admin";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";
import {
  donneesFormulaire,
  erreurSimple,
  erreurValidation,
  valeursSaisies,
  type EtatFormulaire,
} from "@/lib/formulaire";
import { journaliser } from "@/lib/journal";
import { creerClientAdmin } from "@/lib/supabase/admin";
import { creerClientServeur } from "@/lib/supabase/serveur";

const REFUS = "Action réservée au Super Admin (double authentification validée).";

/** Demande d'exercice d'un droit RGPD, connecté ou non (R25.4). */
export async function deposerDemandeRgpd(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["type", "message", "email"]);
  const analyse = schemaDemandeRgpd.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur && analyse.data.email === "") {
    return {
      ok: false,
      erreur: {
        code: "DONNEES_INVALIDES",
        message: "Certaines informations sont à corriger.",
        champs: { email: "Indiquez votre adresse e-mail pour recevoir la réponse." },
      },
      valeurs,
    };
  }
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("deposer_demande_rgpd", {
    type_demande: analyse.data.type,
    message: analyse.data.message,
    email: analyse.data.email || null,
  });
  if (error) {
    if (error.code === "22023" || error.code === "54000") {
      return erreurSimple(
        error.code === "54000" ? "LIMITE_ATTEINTE" : "DONNEES_INVALIDES",
        error.message,
        valeurs,
      );
    }
    return erreurSimple("SERVICE_INDISPONIBLE", "Envoi impossible. Réessayez.", valeurs);
  }
  revalidatePath("/compte/donnees");
  return {
    ok: true,
    message:
      "Votre demande est enregistrée. Nous vous répondons par e-mail dans un délai d'un mois au plus.",
  };
}

/** Acceptation de la version en vigueur des CGU (comptes créés avant B25). */
export async function accepterCgu(): Promise<void> {
  const supabase = await creerClientServeur();
  await supabase.rpc("accepter_cgu", { version: VERSION_CGU });
  revalidatePath("/compte", "layout");
}

/**
 * Suppression de son compte (R25.5). La base anonymise le profil et les coordonnées de client ;
 * le serveur neutralise ensuite la connexion (adresse remplacée, mot de passe aléatoire, accès bloqué).
 */
export async function supprimerMonCompte(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const analyse = schemaSuppressionCompte.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error);
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) return erreurSimple("NON_AUTHENTIFIE", "Reconnectez-vous puis réessayez.");

  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("supprimer_mon_compte");
  if (error) {
    if (error.code === "55000" || error.code === "42501") {
      return erreurSimple("ACCES_REFUSE", `${error.message}.`);
    }
    return erreurSimple("SERVICE_INDISPONIBLE", "Suppression impossible. Réessayez.");
  }

  // Déconnexion de tous les appareils tant que la session est encore valide.
  await supabase.auth.signOut({ scope: "global" });
  // 1. Connexion bloquée (mot de passe aléatoire jamais montré, accès bloqué) : indispensable.
  const admin = creerClientAdmin().auth.admin;
  const { error: erreurBlocage } = await admin.updateUserById(utilisateur.id, {
    password: randomBytes(32).toString("base64url"),
    user_metadata: {},
    ban_duration: "876000h",
  });
  if (erreurBlocage)
    console.error("Blocage du compte supprimé impossible", { code: erreurBlocage.code });
  // 2. Adresse e-mail remplacée, pour qu'elle disparaisse et puisse resservir.
  const { error: erreurEmail } = await admin.updateUserById(utilisateur.id, {
    email: `supprime-${utilisateur.id}@comptes-supprimes.restoeat.invalid`,
    email_confirm: true,
  });
  if (erreurEmail) console.error("Remplacement de l'e-mail impossible", { code: erreurEmail.code });
  redirect("/connexion?message=compte-supprime");
}

/** Traitement d'une demande RGPD par le Super Admin. */
export async function traiterDemandeRgpd(
  demandeId: string,
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, ["statut", "reponse"]);
  const analyse = schemaTraitementDemandeRgpd.safeParse(donneesFormulaire(formData));
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  if (!(await superAdminVerifie())) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const supabase = await creerClientServeur();
  const { error } = await supabase.rpc("admin_traiter_demande_rgpd", {
    demande: demandeId,
    statut: analyse.data.statut,
    reponse: analyse.data.reponse || null,
  });
  if (error) {
    return erreurSimple(
      error.code === "22023" ? "DONNEES_INVALIDES" : "SERVICE_INDISPONIBLE",
      error.code === "22023" ? `${error.message}.` : "Enregistrement impossible. Réessayez.",
      valeurs,
    );
  }
  revalidatePath("/admin/donnees-personnelles");
  return { ok: true, message: "Demande mise à jour." };
}

/** Purge des données dont la durée de conservation est dépassée (R25.3). */
export async function purgerDonnees(): Promise<EtatFormulaire> {
  if (!(await superAdminVerifie())) return erreurSimple("ACCES_REFUSE", REFUS);
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("admin_purger_donnees");
  if (error) return erreurSimple("SERVICE_INDISPONIBLE", "Purge impossible. Réessayez.");
  const bilan = data as {
    tentatives_connexion: number;
    echecs_appairage: number;
    codes_appairage: number;
    clients_anonymises: number;
    commandes_anonymisees: number;
    demandes_rgpd: number;
  };
  const total = Object.values(bilan).reduce((somme, n) => somme + n, 0);
  return {
    ok: true,
    message:
      total === 0
        ? "Rien à purger : aucune donnée n'a dépassé sa durée de conservation."
        : `Purge faite : ${bilan.tentatives_connexion} tentatives de connexion, ${bilan.codes_appairage + bilan.echecs_appairage} traces d'appairage, ${bilan.clients_anonymises} fiches clients et ${bilan.commandes_anonymisees} commandes anonymisées, ${bilan.demandes_rgpd} demandes clôturées supprimées.`,
  };
}

const champTexte = z.string().trim().max(300, "300 caractères au maximum.");
const schemaInformationsLegales = z.object({
  raisonSociale: champTexte.min(1, "La raison sociale est obligatoire."),
  formeJuridique: champTexte,
  capital: champTexte,
  siege: champTexte,
  registre: champTexte,
  identifiantFiscal: champTexte,
  directeurPublication: champTexte,
  emailContact: z.union([z.literal(""), z.email("Adresse e-mail invalide.").max(254)]),
  emailDonnees: z.union([z.literal(""), z.email("Adresse e-mail invalide.").max(254)]),
  hebergeur: champTexte,
  hebergeurDonnees: champTexte,
});
export type SaisieInformationsLegales = z.input<typeof schemaInformationsLegales>;
const CHAMPS_LEGAUX = Object.keys(schemaInformationsLegales.shape);

/** Informations de l'éditeur affichées dans les mentions légales, CGU et CGV. */
export async function enregistrerInformationsLegales(
  _etat: EtatFormulaire,
  formData: FormData,
): Promise<EtatFormulaire> {
  const valeurs = valeursSaisies(formData, CHAMPS_LEGAUX);
  const analyse = schemaInformationsLegales.safeParse(
    Object.fromEntries(CHAMPS_LEGAUX.map((champ) => [champ, String(formData.get(champ) ?? "")])),
  );
  if (!analyse.success) return erreurValidation(analyse.error, valeurs);
  const administrateur = await superAdminVerifie();
  if (!administrateur) return erreurSimple("ACCES_REFUSE", REFUS, valeurs);
  const d = analyse.data;
  const vide = (v: string) => (v === "" ? null : v);
  const supabase = await creerClientServeur();
  const { data, error } = await supabase
    .from("parametres_plateforme")
    .update({
      valeur: {
        raison_sociale: d.raisonSociale,
        forme_juridique: vide(d.formeJuridique),
        capital: vide(d.capital),
        siege: vide(d.siege),
        registre: vide(d.registre),
        identifiant_fiscal: vide(d.identifiantFiscal),
        directeur_publication: vide(d.directeurPublication),
        email_contact: vide(d.emailContact.toLowerCase()),
        email_donnees: vide(d.emailDonnees.toLowerCase()),
        hebergeur: vide(d.hebergeur),
        hebergeur_donnees: vide(d.hebergeurDonnees),
      },
      maj_par: administrateur.id,
    })
    .eq("cle", "informations_legales")
    .select("cle");
  if (error || !data?.length) {
    return erreurSimple("SERVICE_INDISPONIBLE", "Enregistrement impossible. Réessayez.", valeurs);
  }
  await journaliser({
    action: "plateforme.parametres_modifies",
    acteurId: administrateur.id,
    acteurType: "super_admin",
    cibleTable: "parametres_plateforme",
    details: { cles: ["informations_legales"] },
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Informations légales enregistrées.", valeurs };
}

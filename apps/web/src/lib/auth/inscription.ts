import "server-only";
import { cookies } from "next/headers";
import { envoyerEmail } from "@/lib/email";
import { lireEnvPublic } from "@/lib/env";
import { creerClientAdmin } from "@/lib/supabase/admin";
import { DUREE_CODE_MINUTES } from "./double-authentification";

/** Cookie qui relie le navigateur à sa demande d'inscription (identifiant aléatoire, 30 minutes). */
export const COOKIE_INSCRIPTION = "inscription_en_cours";

export interface DemandeInscription {
  id: string;
  email: string;
  prenom: string;
  nom: string;
  telephone: string;
  type: "client" | "personnel";
  cgu_version: string | null;
  /** Faux si le code a expiré ou a été bloqué : il faut en demander un nouveau. */
  utilisable: boolean;
}

export async function lireIdentifiantDemande(): Promise<string | null> {
  const valeur = (await cookies()).get(COOKIE_INSCRIPTION)?.value ?? "";
  return /^[0-9a-f-]{36}$/i.test(valeur) ? valeur : null;
}

export async function memoriserDemande(id: string, suivant: string) {
  const magasin = await cookies();
  const options = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 30 * 60,
  };
  magasin.set(COOKIE_INSCRIPTION, id, options);
  magasin.set(`${COOKIE_INSCRIPTION}_suivant`, suivant, options);
}

export async function lireSuivantDemande(): Promise<string | null> {
  return (await cookies()).get(`${COOKIE_INSCRIPTION}_suivant`)?.value ?? null;
}

export async function oublierDemande() {
  const magasin = await cookies();
  magasin.delete(COOKIE_INSCRIPTION);
  magasin.delete(`${COOKIE_INSCRIPTION}_suivant`);
}

export async function lireDemande(id: string): Promise<DemandeInscription | null> {
  const { data, error } = await creerClientAdmin().rpc("lire_inscription_en_attente", {
    demande: id,
  });
  if (error) {
    console.error("Lecture de la demande d'inscription impossible", { code: error.code });
    return null;
  }
  return (data as DemandeInscription | null) ?? null;
}

export type ResultatEnvoiInscription =
  | { ok: true; id: string }
  | { ok: false; raison: "LIMITE_ATTEINTE" | "SERVICE_INDISPONIBLE"; message: string };

/**
 * Enregistre la demande (ou la renouvelle) et envoie le code à 6 chiffres par e-mail.
 * Si l'adresse a déjà un compte, l'e-mail le dit et propose la connexion : la page ne révèle
 * jamais quelles adresses sont inscrites.
 */
export async function envoyerCodeInscription(demande: {
  email: string;
  prenom: string;
  nom: string;
  telephone: string;
  type: "client" | "personnel";
  cguVersion: string | null;
  id?: string;
}): Promise<ResultatEnvoiInscription> {
  const { data, error } = await creerClientAdmin().rpc("creer_inscription_en_attente", {
    adresse: demande.email,
    prenom_saisi: demande.prenom,
    nom_saisi: demande.nom,
    telephone_saisi: demande.telephone,
    type_compte: demande.type,
    version_cgu: demande.cguVersion,
    demande: demande.id ?? null,
  });
  if (error) {
    console.error("Création de la demande d'inscription impossible", { code: error.code });
    return {
      ok: false,
      raison: "SERVICE_INDISPONIBLE",
      message: "Le code n'a pas pu être créé. Réessayez.",
    };
  }
  const reponse = data as { id: string; code: string; compte_existant: boolean } | null;
  if (!reponse) {
    return {
      ok: false,
      raison: "LIMITE_ATTEINTE",
      message: "Un code vient d'être envoyé. Patientez une minute avant d'en demander un autre.",
    };
  }

  const site = lireEnvPublic().NEXT_PUBLIC_APP_URL;
  const texte = reponse.compte_existant
    ? [
        `Bonjour ${demande.prenom},`,
        "",
        "Quelqu'un (sans doute vous) a demandé à créer un compte Eatresto avec cette adresse, mais un compte existe déjà.",
        "",
        `Connectez-vous ici : ${site}/connexion`,
        `Mot de passe oublié ? ${site}/mot-de-passe-oublie`,
        "",
        "Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.",
        "",
        "L'équipe Eatresto",
      ]
    : [
        `Bonjour ${demande.prenom},`,
        "",
        `Votre code de confirmation Eatresto : ${reponse.code}`,
        "",
        `Saisissez-le sur la page d'inscription. Il est valable ${DUREE_CODE_MINUTES} minutes et ne sert qu'une fois. Ne le communiquez à personne : l'équipe Eatresto ne vous le demandera jamais.`,
        "",
        "Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.",
        "",
        "L'équipe Eatresto",
      ];

  const envoi = await envoyerEmail({
    a: demande.email,
    sujet: reponse.compte_existant
      ? "Vous avez déjà un compte Eatresto"
      : "Votre code de confirmation Eatresto",
    texte: texte.join("\n"),
  });
  if (!envoi.ok) {
    return { ok: false, raison: "SERVICE_INDISPONIBLE", message: envoi.message };
  }
  return { ok: true, id: reponse.id };
}

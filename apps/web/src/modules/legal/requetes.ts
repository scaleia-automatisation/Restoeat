import "server-only";
import { cache } from "react";
import { adresseRestoeat } from "@/lib/email";
import { creerClientServeur } from "@/lib/supabase/serveur";

/** Informations de l'éditeur affichées dans les pages légales (modifiables par le Super Admin). */
export interface InformationsLegales {
  raisonSociale: string;
  formeJuridique: string | null;
  capital: string | null;
  siege: string | null;
  registre: string | null;
  identifiantFiscal: string | null;
  directeurPublication: string | null;
  emailContact: string | null;
  emailDonnees: string | null;
  hebergeur: string | null;
  hebergeurDonnees: string | null;
  /** E-mail du support : celui des paramètres, sinon bonjour@ sur le domaine Restoeat. */
  contactSupport: { nom: string; email: string; telephone: string | null };
}

const texte = (valeur: unknown): string | null =>
  typeof valeur === "string" && valeur.trim() !== "" ? valeur.trim() : null;

export const informationsLegales = cache(async (): Promise<InformationsLegales> => {
  const supabase = await creerClientServeur();
  const { data } = await supabase.rpc("informations_legales");
  const v = (data ?? {}) as Record<string, unknown>;
  const contact = (v.contact_support ?? {}) as Record<string, unknown>;
  return {
    raisonSociale: texte(v.raison_sociale) ?? "Restoeat",
    formeJuridique: texte(v.forme_juridique),
    capital: texte(v.capital),
    siege: texte(v.siege),
    registre: texte(v.registre),
    identifiantFiscal: texte(v.identifiant_fiscal),
    directeurPublication: texte(v.directeur_publication),
    emailContact: texte(v.email_contact),
    emailDonnees: texte(v.email_donnees),
    hebergeur: texte(v.hebergeur),
    hebergeurDonnees: texte(v.hebergeur_donnees),
    contactSupport: {
      nom: texte(contact.nom) ?? "Restoeat",
      email: texte(contact.email) ?? adresseRestoeat("bonjour"),
      telephone: texte(contact.telephone),
    },
  };
});

/** Adresse à laquelle écrire pour les données personnelles. */
export function adresseDonnees(infos: InformationsLegales): string {
  return infos.emailDonnees ?? infos.emailContact ?? infos.contactSupport.email;
}

export interface DemandeRgpd {
  id: string;
  email: string;
  type: string;
  message: string;
  statut: "recue" | "en_cours" | "traitee" | "refusee";
  reponse: string | null;
  creeLe: string;
  traiteeLe: string | null;
}

function versDemande(ligne: Record<string, unknown>): DemandeRgpd {
  return {
    id: ligne.id as string,
    email: ligne.email as string,
    type: ligne.type as string,
    message: ligne.message as string,
    statut: ligne.statut as DemandeRgpd["statut"],
    reponse: (ligne.reponse as string | null) ?? null,
    creeLe: ligne.cree_le as string,
    traiteeLe: (ligne.traitee_le as string | null) ?? null,
  };
}

/** Demandes RGPD lisibles par l'utilisateur connecté (les siennes ; toutes pour le Super Admin). */
export async function demandesRgpd(statut?: DemandeRgpd["statut"]): Promise<DemandeRgpd[]> {
  const supabase = await creerClientServeur();
  let requete = supabase
    .from("demandes_rgpd")
    .select("id, email, type, message, statut, reponse, cree_le, traitee_le")
    .order("cree_le", { ascending: false })
    .limit(200);
  if (statut) requete = requete.eq("statut", statut);
  const { data, error } = await requete;
  if (error) throw new Error("Lecture des demandes impossible");
  return (data ?? []).map(versDemande);
}

/** Version des CGU acceptée par l'utilisateur connecté (null si jamais acceptées). */
export async function maVersionCgu(utilisateurId: string): Promise<string | null> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("utilisateurs")
    .select("cgu_version")
    .eq("id", utilisateurId)
    .maybeSingle();
  return (data?.cgu_version as string | null | undefined) ?? null;
}

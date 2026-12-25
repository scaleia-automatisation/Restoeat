import "server-only";
import { creerClientServeur } from "@/lib/supabase/serveur";

export interface Caisse {
  id: string;
  nom: string;
  fond_defaut: number;
  actif: boolean;
}

export interface SessionCaisse {
  id: string;
  caisse_id: string;
  jour: string;
  fond_initial: number;
  ouverte_le: string;
  fermee_le: string | null;
  ecart_total: number | null;
  commentaire: string | null;
  etat: Record<
    string,
    {
      libelle: string;
      code: string;
      attendu: number;
      compte: number;
      ecart: number;
      encaisse: number;
    }
  > | null;
}

export interface LigneEtatSession {
  moyen_id: string;
  code: string;
  libelle: string;
  encaisse: number;
  rembourse: number;
  attendu: number;
}

export interface CaisseGlobale {
  jour: string;
  total: number;
  commandes: number;
  impayees: number;
  moyens: { libelle: string; total: number }[];
  sessions: {
    id: string;
    caisse: string;
    employe: string;
    ouverte_le: string;
    fermee_le: string | null;
    fond: number;
    ecart: number | null;
    commentaire: string | null;
    total: number;
  }[];
}

export interface Responsable {
  id: string;
  prenom: string;
  nom: string;
  email: string | null;
  whatsapp: string | null;
  actif: boolean;
}

export async function caissesRestaurant(restaurantId: string): Promise<Caisse[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("caisses")
    .select("id, nom, fond_defaut, actif")
    .eq("restaurant_id", restaurantId)
    .order("nom");
  return (data ?? []) as Caisse[];
}

/** Session ouverte de l'utilisateur connecté dans ce restaurant, s'il en a une. */
export async function maSessionOuverte(restaurantId: string): Promise<SessionCaisse | null> {
  const supabase = await creerClientServeur();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase
    .from("sessions_caisse")
    .select(
      "id, caisse_id, jour, fond_initial, ouverte_le, fermee_le, ecart_total, commentaire, etat",
    )
    .eq("restaurant_id", restaurantId)
    .eq("utilisateur_id", user.id)
    .is("fermee_le", null)
    .maybeSingle();
  return (data as SessionCaisse | null) ?? null;
}

/** Vrai quand le restaurant a des caisses et que l'utilisateur n'a pas ouvert la sienne (R9.13). */
export async function caisseAOuvrir(restaurantId: string): Promise<boolean> {
  const [caisses, session] = await Promise.all([
    caissesRestaurant(restaurantId),
    maSessionOuverte(restaurantId),
  ]);
  return session === null && caisses.some((caisse) => caisse.actif);
}

export async function sessionParId(
  restaurantId: string,
  sessionId: string,
): Promise<SessionCaisse | null> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("sessions_caisse")
    .select(
      "id, caisse_id, jour, fond_initial, ouverte_le, fermee_le, ecart_total, commentaire, etat",
    )
    .eq("restaurant_id", restaurantId)
    .eq("id", sessionId)
    .maybeSingle();
  return (data as SessionCaisse | null) ?? null;
}

export async function etatSession(sessionId: string): Promise<LigneEtatSession[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase.rpc("etat_session_caisse", { session: sessionId });
  return ((data ?? []) as LigneEtatSession[]).map((ligne) => ({
    ...ligne,
    encaisse: Number(ligne.encaisse),
    rembourse: Number(ligne.rembourse),
    attendu: Number(ligne.attendu),
  }));
}

export async function caisseGlobale(
  restaurantId: string,
  jour: string | null,
): Promise<CaisseGlobale | null> {
  const supabase = await creerClientServeur();
  const { data, error } = await supabase.rpc("caisse_globale", {
    restaurant: restaurantId,
    jour,
  });
  if (error || !data) return null;
  return data as CaisseGlobale;
}

export async function responsablesRestaurant(restaurantId: string): Promise<Responsable[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("responsables")
    .select("id, prenom, nom, email, whatsapp, actif")
    .eq("restaurant_id", restaurantId)
    .order("prenom");
  return (data ?? []) as Responsable[];
}

export interface PeriodeChiffre {
  periode: string;
  encaisse: number;
  rembourse: number;
  net: number;
  tickets: number;
}

export async function chiffreAffaires(
  restaurantId: string,
  granularite: "day" | "week" | "month",
  debut: string,
  fin: string,
): Promise<PeriodeChiffre[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase.rpc("chiffre_affaires", {
    restaurant: restaurantId,
    granularite,
    debut,
    fin,
  });
  return ((data ?? []) as PeriodeChiffre[]).map((ligne) => ({
    ...ligne,
    encaisse: Number(ligne.encaisse),
    rembourse: Number(ligne.rembourse),
    net: Number(ligne.net),
  }));
}

export interface Vente {
  id: string;
  code: string;
  le: string;
  montant: number;
  moyen: string;
  par: string | null;
  commande: string | null;
  ticket: number | null;
  annulation: boolean;
}

/** Historique des encaissements d'une période : date, heure, ticket et code d'encaissement. */
export async function ventesPeriode(
  restaurantId: string,
  debut: string,
  fin: string,
): Promise<Vente[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("encaissements")
    .select(
      "id, sequence, montant, enregistre_le, annule_encaissement_id, moyens_paiement(libelle), utilisateurs(prenom), paiements_commandes(commandes(id, numero:numero_affiche, tickets(numero, type)))",
    )
    .eq("restaurant_id", restaurantId)
    .gte("enregistre_le", debut)
    .lt("enregistre_le", fin)
    .order("enregistre_le", { ascending: false })
    .limit(500);
  type Ligne = {
    id: string;
    sequence: number;
    montant: number;
    enregistre_le: string;
    annule_encaissement_id: string | null;
    moyens_paiement: { libelle: string } | null;
    utilisateurs: { prenom: string } | null;
    paiements_commandes: {
      commandes: { numero: string; tickets: { numero: number; type: string }[] } | null;
    }[];
  };
  return ((data ?? []) as unknown as Ligne[]).map((ligne) => {
    const commande = ligne.paiements_commandes[0]?.commandes ?? null;
    return {
      id: ligne.id,
      code: `E-${String(ligne.sequence).padStart(6, "0")}`,
      le: ligne.enregistre_le,
      montant: ligne.montant,
      moyen: ligne.moyens_paiement?.libelle ?? "",
      par: ligne.utilisateurs?.prenom ?? null,
      commande: ligne.paiements_commandes.length === 1 ? (commande?.numero ?? null) : null,
      ticket: commande?.tickets.find((t) => t.type === "ticket")?.numero ?? null,
      annulation: ligne.annule_encaissement_id !== null,
    };
  });
}

import "server-only";
import type { NumeroDeCommande } from "@restoeat/shared";
import { creerClientServeur } from "@/lib/supabase/serveur";

export interface EncaissementCommande {
  id: string;
  moyenId: string;
  moyen: string;
  montant: number;
  /** Paiement groupé dont fait partie l'encaissement. */
  regroupementId: string | null;
  recu: number | null;
  rendu: number | null;
  payeur: string | null;
  reference: string | null;
  motif: string | null;
  annule: boolean;
  estAnnulation: boolean;
  /** Prénom de l'employé qui a encaissé. */
  par: string | null;
  le: string;
}

const CHAMPS_ENCAISSEMENT =
  "id, montant, montant_recu, rendu, payeur, reference_externe, motif, annule_encaissement_id, regroupement_id, enregistre_le, moyen_paiement_id, moyens_paiement(libelle), utilisateurs(prenom)";

interface EncaissementBrut {
  id: string;
  montant: number;
  montant_recu: number | null;
  rendu: number | null;
  payeur: string | null;
  reference_externe: string | null;
  motif: string | null;
  annule_encaissement_id: string | null;
  regroupement_id: string | null;
  enregistre_le: string;
  moyen_paiement_id: string;
  moyens_paiement: { libelle: string } | null;
  utilisateurs: { prenom: string } | null;
}

function versEncaissements(bruts: EncaissementBrut[]): EncaissementCommande[] {
  const annules = new Set(bruts.map((ligne) => ligne.annule_encaissement_id).filter(Boolean));
  return bruts
    .map((ligne) => ({
      id: ligne.id,
      moyenId: ligne.moyen_paiement_id,
      moyen: ligne.moyens_paiement?.libelle ?? "",
      montant: ligne.montant,
      regroupementId: ligne.regroupement_id,
      recu: ligne.montant_recu,
      rendu: ligne.rendu,
      payeur: ligne.payeur,
      reference: ligne.reference_externe,
      motif: ligne.motif,
      annule: annules.has(ligne.id),
      estAnnulation: ligne.annule_encaissement_id !== null,
      par: ligne.utilisateurs?.prenom ?? null,
      le: ligne.enregistre_le,
    }))
    .sort((a, b) => a.le.localeCompare(b.le));
}

/** Encaissements, remboursements et tickets d'une commande (R9.6). */
export async function caisseCommande(commandeId: string) {
  const supabase = await creerClientServeur();
  const [{ data: paiements }, { data: remboursements }, { data: tickets }] = await Promise.all([
    supabase
      .from("paiements_commandes")
      .select(`montant, encaissements(${CHAMPS_ENCAISSEMENT})`)
      .eq("commande_id", commandeId),
    supabase
      .from("remboursements")
      .select("id, montant, motif, le, moyens_paiement(libelle)")
      .eq("commande_id", commandeId)
      .order("le"),
    supabase
      .from("tickets")
      .select("id, numero, type, emis_le")
      .eq("commande_id", commandeId)
      .order("emis_le"),
  ]);
  const encaissements = versEncaissements(
    (paiements ?? [])
      .map((ligne) => ligne.encaissements as unknown as EncaissementBrut | null)
      .filter((ligne): ligne is EncaissementBrut => ligne !== null),
  );
  return {
    encaissements,
    remboursements: (remboursements ?? []).map((ligne) => ({
      id: ligne.id as string,
      montant: ligne.montant as number,
      motif: ligne.motif as string,
      le: ligne.le as string,
      moyen: (ligne.moyens_paiement as unknown as { libelle: string } | null)?.libelle ?? "",
    })),
    tickets: (tickets ?? []) as { id: string; numero: number; type: string; emis_le: string }[],
  };
}

export async function moyensActifs(restaurantId: string) {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("moyens_paiement")
    .select("id, libelle, rendu_monnaie")
    .eq("restaurant_id", restaurantId)
    .eq("actif", true)
    .order("position");
  return (data ?? []) as { id: string; libelle: string; rendu_monnaie: boolean }[];
}

export async function totauxCaisseJour(restaurantId: string) {
  const supabase = await creerClientServeur();
  const { data } = await supabase.rpc("totaux_caisse_jour", { restaurant: restaurantId });
  return (
    (data ?? []) as { moyen_id: string; libelle: string; nombre: number; total: number }[]
  ).map((ligne) => ({ ...ligne, total: Number(ligne.total) }));
}

/**
 * Commandes à encaisser : celles du jour, et celles prises depuis moins de 12 heures. Une table servie
 * avant minuit se paie encore après. Les plus anciennes d'abord.
 */
export async function commandesAEncaisser(restaurantId: string) {
  const supabase = await creerClientServeur();
  const { data: jour } = await supabase.rpc("jour_service", { restaurant: restaurantId });
  if (!jour) return [];
  const recente = new Date(Date.now() - 12 * 3_600_000).toISOString();
  const { data } = await supabase
    .from("commandes")
    .select(
      "id, numero:numero_affiche, jour_service, mode, emplacement, prenom_client, total, remise, montant_paye, montant_rembourse, statut_paiement",
    )
    .eq("restaurant_id", restaurantId)
    .or(`jour_service.eq.${jour},cree_le.gt.${recente}`)
    .neq("statut", "annulee")
    .in("statut_paiement", ["non_payee", "partiellement_payee"])
    .order("jour_service")
    .order("numero");
  return (data ?? []).map((ligne) => ({
    id: ligne.id as string,
    numero: ligne.numero as string,
    jourPasse: (ligne.jour_service as string) < (jour as string),
    mode: ligne.mode as string,
    emplacement: ligne.emplacement as string | null,
    prenomClient: ligne.prenom_client as string | null,
    total: (ligne.total as number) - (ligne.remise as number),
    reste:
      (ligne.total as number) -
      (ligne.remise as number) -
      ((ligne.montant_paye as number) - (ligne.montant_rembourse as number)),
  }));
}

export async function ticketParId(restaurantId: string, ticketId: string) {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("tickets")
    .select("id, numero, type, contenu, emis_le, commande_id")
    .eq("restaurant_id", restaurantId)
    .eq("id", ticketId)
    .maybeSingle();
  return data as {
    id: string;
    numero: number;
    type: "ticket" | "duplicata";
    contenu: ContenuTicket;
    emis_le: string;
    commande_id: string;
  } | null;
}

export interface ContenuTicket {
  restaurant: {
    nom: string;
    raison_sociale: string | null;
    adresse: string | null;
    code_postal: string | null;
    ville: string | null;
    telephone: string | null;
    numero_entreprise: string | null;
    numero_tva: string | null;
    fuseau_horaire: string;
  };
  commande: NumeroDeCommande & { mode: string; emplacement: string | null; cree_le: string };
  lignes: {
    nom: string;
    variante: string | null;
    quantite: number;
    prix_unitaire: number;
    options: { nom: string; quantite: number; prix_supplement: number }[];
  }[];
  total: number;
  remise: number;
  /** Absent des tickets émis avant les profils de remise. */
  remise_libelle?: string | null;
  /** Absents des tickets émis avant les codes promo. */
  code_promo?: string | null;
  code_promo_pourcentage?: number | null;
  carte_fidelite?: string | null;
  /** Absents des tickets émis avant les points de fidélité. */
  remise_points?: number;
  points_utilises?: number;
  points?: { solde: number; gagnes: number } | null;
  a_payer: number;
  tva: { taux_pdm: number; base_ttc: number; tva: number }[];
  paiements: { moyen: string; montant: number; recu: number | null; rendu: number | null }[];
  paye: number;
}

export async function regroupementParId(restaurantId: string, regroupementId: string) {
  const supabase = await creerClientServeur();
  const { data: groupe } = await supabase
    .from("regroupements_commandes")
    .select("id, total, statut, cree_le")
    .eq("restaurant_id", restaurantId)
    .eq("id", regroupementId)
    .maybeSingle();
  if (!groupe) return null;
  const [{ data: liens }, { data: encaissements }] = await Promise.all([
    supabase
      .from("regroupements_commandes_commandes")
      .select(
        "commandes(id, numero:numero_affiche, total, remise, montant_paye, montant_rembourse, statut_paiement, cree_le)",
      )
      .eq("regroupement_id", regroupementId),
    supabase
      .from("encaissements")
      .select(CHAMPS_ENCAISSEMENT)
      .eq("regroupement_id", regroupementId)
      .order("sequence"),
  ]);
  const recus = (encaissements ?? []) as unknown as EncaissementBrut[];
  // Une contre-passation ne porte pas le groupe : elle se retrouve par l'encaissement annulé.
  const { data: annulations } = recus.length
    ? await supabase
        .from("encaissements")
        .select(CHAMPS_ENCAISSEMENT)
        .in(
          "annule_encaissement_id",
          recus.map((ligne) => ligne.id),
        )
    : { data: [] };
  type CommandeBrute = {
    id: string;
    numero: number;
    total: number;
    remise: number;
    montant_paye: number;
    montant_rembourse: number;
    statut_paiement: string;
    cree_le: string;
  };
  const commandes = (liens ?? [])
    .map((lien) => lien.commandes as unknown as CommandeBrute | null)
    .filter((commande): commande is CommandeBrute => commande !== null)
    .sort((a, b) => a.cree_le.localeCompare(b.cree_le))
    .map((commande) => ({
      id: commande.id,
      numero: commande.numero,
      total: commande.total,
      statutPaiement: commande.statut_paiement,
      reste: Math.max(
        commande.total - commande.remise - (commande.montant_paye - commande.montant_rembourse),
        0,
      ),
    }));
  return {
    id: groupe.id as string,
    total: groupe.total as number,
    statut: groupe.statut as "ouvert" | "solde" | "annule",
    commandes,
    reste: commandes.reduce((somme, commande) => somme + commande.reste, 0),
    encaissements: versEncaissements([
      ...recus,
      ...((annulations ?? []) as unknown as EncaissementBrut[]),
    ]),
  };
}

export interface Cloture {
  id: string;
  type: "journaliere" | "mensuelle" | "annuelle";
  periodeDebut: string;
  periodeFin: string;
  totaux: {
    commandes: number;
    annulees: number;
    chiffre_affaires: number;
    remises: number;
    encaisse: number;
    rembourse: number;
    par_moyen: { moyen: string; total: number; nombre: number }[];
    remboursements: { moyen: string; total: number }[];
    par_tva: { taux_pdm: number; base_ttc: number; tva: number }[];
  };
  creeLe: string;
  empreinte: string;
}

export async function cloturesRestaurant(restaurantId: string): Promise<Cloture[]> {
  const supabase = await creerClientServeur();
  const { data } = await supabase
    .from("clotures_caisse")
    .select("id, type, periode_debut, periode_fin, totaux, cree_le, empreinte")
    .eq("restaurant_id", restaurantId)
    .order("sequence", { ascending: false })
    .limit(120);
  return (data ?? []).map((ligne) => ({
    id: ligne.id,
    type: ligne.type,
    periodeDebut: ligne.periode_debut,
    periodeFin: ligne.periode_fin,
    totaux: ligne.totaux,
    creeLe: ligne.cree_le,
    empreinte: ligne.empreinte,
  }));
}

export interface Operation {
  type: "encaissement" | "annulation" | "remboursement" | "ticket";
  le: string;
  libelle: string;
  montant: number | null;
  commande: string | null;
  par: string | null;
  motif: string | null;
}

/** Journal des opérations de caisse entre deux instants. */
export async function operationsCaisse(
  restaurantId: string,
  debut: string,
  fin: string,
): Promise<Operation[]> {
  const supabase = await creerClientServeur();
  const [{ data: encaissements }, { data: remboursements }, { data: tickets }] = await Promise.all([
    supabase
      .from("encaissements")
      .select(
        "montant, motif, annule_encaissement_id, enregistre_le, moyens_paiement(libelle), utilisateurs(prenom), paiements_commandes(commandes(numero:numero_affiche))",
      )
      .eq("restaurant_id", restaurantId)
      .gte("enregistre_le", debut)
      .lt("enregistre_le", fin),
    supabase
      .from("remboursements")
      .select(
        "montant, motif, le, moyens_paiement(libelle), utilisateurs(prenom), commandes(numero:numero_affiche)",
      )
      .eq("restaurant_id", restaurantId)
      .gte("le", debut)
      .lt("le", fin),
    supabase
      .from("tickets")
      .select("numero, type, emis_le, utilisateurs(prenom), commandes(numero:numero_affiche)")
      .eq("restaurant_id", restaurantId)
      .gte("emis_le", debut)
      .lt("emis_le", fin),
  ]);
  const prenom = (valeur: unknown) => (valeur as { prenom: string } | null)?.prenom ?? null;
  const numero = (valeur: unknown) => (valeur as { numero: string } | null)?.numero ?? null;
  const operations: Operation[] = [
    ...(encaissements ?? []).map((ligne) => {
      const commandes = (ligne.paiements_commandes as unknown as { commandes: unknown }[]) ?? [];
      return {
        type: (ligne.annule_encaissement_id ? "annulation" : "encaissement") as Operation["type"],
        le: ligne.enregistre_le as string,
        libelle: (ligne.moyens_paiement as unknown as { libelle: string } | null)?.libelle ?? "",
        montant: ligne.montant as number,
        commande: commandes.length === 1 ? numero(commandes[0]!.commandes) : null,
        par: prenom(ligne.utilisateurs),
        motif: ligne.motif as string | null,
      };
    }),
    ...(remboursements ?? []).map((ligne) => ({
      type: "remboursement" as const,
      le: ligne.le as string,
      libelle: (ligne.moyens_paiement as unknown as { libelle: string } | null)?.libelle ?? "",
      montant: -(ligne.montant as number),
      commande: numero(ligne.commandes),
      par: prenom(ligne.utilisateurs),
      motif: ligne.motif as string,
    })),
    ...(tickets ?? []).map((ligne) => ({
      type: "ticket" as const,
      le: ligne.emis_le as string,
      libelle: `${ligne.type === "duplicata" ? "Duplicata" : "Ticket"} n° ${ligne.numero}`,
      montant: null,
      commande: numero(ligne.commandes),
      par: prenom(ligne.utilisateurs),
      motif: null,
    })),
  ];
  return operations.sort((a, b) => b.le.localeCompare(a.le));
}

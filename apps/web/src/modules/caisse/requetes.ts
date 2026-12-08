import "server-only";
import { creerClientServeur } from "@/lib/supabase/serveur";

export interface EncaissementCommande {
  id: string;
  moyen: string;
  montant: number;
  recu: number | null;
  rendu: number | null;
  payeur: string | null;
  reference: string | null;
  motif: string | null;
  annule: boolean;
  estAnnulation: boolean;
  le: string;
}

/** Encaissements, remboursements et tickets d'une commande (R9.6). */
export async function caisseCommande(commandeId: string) {
  const supabase = await creerClientServeur();
  const [{ data: paiements }, { data: remboursements }, { data: tickets }] = await Promise.all([
    supabase
      .from("paiements_commandes")
      .select(
        "montant, encaissements(id, montant, montant_recu, rendu, payeur, reference_externe, motif, annule_encaissement_id, enregistre_le, moyens_paiement(libelle))",
      )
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
  type Brut = {
    id: string;
    montant: number;
    montant_recu: number | null;
    rendu: number | null;
    payeur: string | null;
    reference_externe: string | null;
    motif: string | null;
    annule_encaissement_id: string | null;
    enregistre_le: string;
    moyens_paiement: { libelle: string } | null;
  };
  const bruts = (paiements ?? [])
    .map((ligne) => ligne.encaissements as unknown as Brut | null)
    .filter((ligne): ligne is Brut => ligne !== null);
  const annules = new Set(bruts.map((ligne) => ligne.annule_encaissement_id).filter(Boolean));
  const encaissements: EncaissementCommande[] = bruts
    .map((ligne) => ({
      id: ligne.id,
      moyen: ligne.moyens_paiement?.libelle ?? "",
      montant: ligne.montant,
      recu: ligne.montant_recu,
      rendu: ligne.rendu,
      payeur: ligne.payeur,
      reference: ligne.reference_externe,
      motif: ligne.motif,
      annule: annules.has(ligne.id),
      estAnnulation: ligne.annule_encaissement_id !== null,
      le: ligne.enregistre_le,
    }))
    .sort((a, b) => a.le.localeCompare(b.le));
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

/** Commandes du jour avec un reste à payer, les plus anciennes d'abord. */
export async function commandesAEncaisser(restaurantId: string) {
  const supabase = await creerClientServeur();
  const { data: jour } = await supabase.rpc("jour_service", { restaurant: restaurantId });
  if (!jour) return [];
  const { data } = await supabase
    .from("commandes")
    .select(
      "id, numero, mode, emplacement, prenom_client, total, remise, montant_paye, montant_rembourse, statut_paiement",
    )
    .eq("restaurant_id", restaurantId)
    .eq("jour_service", jour as string)
    .neq("statut", "annulee")
    .in("statut_paiement", ["non_payee", "partiellement_payee"])
    .order("numero");
  return (data ?? []).map((ligne) => ({
    id: ligne.id as string,
    numero: ligne.numero as number,
    mode: ligne.mode as string,
    emplacement: ligne.emplacement as string | null,
    prenomClient: ligne.prenom_client as string | null,
    total: ligne.total as number,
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
  commande: { numero: number; mode: string; emplacement: string | null; cree_le: string };
  lignes: {
    nom: string;
    variante: string | null;
    quantite: number;
    prix_unitaire: number;
    options: { nom: string; quantite: number; prix_supplement: number }[];
  }[];
  total: number;
  remise: number;
  a_payer: number;
  tva: { taux_pdm: number; base_ttc: number; tva: number }[];
  paiements: { moyen: string; montant: number; recu: number | null; rendu: number | null }[];
  paye: number;
}

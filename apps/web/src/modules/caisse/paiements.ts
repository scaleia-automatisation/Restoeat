import type { SupabaseClient } from "@supabase/supabase-js";

/** Un paiement en vigueur d'une commande : ce qui est annulé ou corrigé n'y figure pas. */
export interface PaiementCommande {
  id: string;
  /** « Acompte » puis « Solde » quand la commande a été payée en plusieurs fois. */
  part: "acompte" | "solde" | "remboursement" | null;
  moyen: string;
  /** Part de cette commande, même si l'encaissement en couvrait plusieurs. */
  montant: number;
  recu: number | null;
  rendu: number | null;
  /** Prénom de l'employé, quand le compte ouvert a le droit de le lire. */
  par: string | null;
  le: string;
}

export interface EncaissementLu {
  commande_id: string;
  montant: number;
  encaissements: {
    id: string;
    montant_recu: number | null;
    rendu: number | null;
    annule_encaissement_id: string | null;
    enregistre_le: string;
    moyens_paiement: { libelle: string } | null;
    utilisateurs: { prenom: string } | null;
  } | null;
}

export interface RemboursementLu {
  id: string;
  commande_id: string;
  montant: number;
  le: string;
  moyens_paiement: { libelle: string } | null;
  utilisateurs: { prenom: string } | null;
}

/** Paiements par commande, du plus ancien au plus récent. `soldees` : commandes entièrement payées. */
export function paiementsParCommande(
  encaissements: EncaissementLu[],
  remboursements: RemboursementLu[],
  soldees: ReadonlySet<string>,
): Record<string, PaiementCommande[]> {
  const annules = new Set(
    encaissements.map((ligne) => ligne.encaissements?.annule_encaissement_id),
  );
  const resultat: Record<string, PaiementCommande[]> = {};
  const enVigueur = encaissements
    .flatMap(({ commande_id, montant, encaissements: detail }) =>
      detail && !detail.annule_encaissement_id && !annules.has(detail.id)
        ? [{ commande_id, montant, detail }]
        : [],
    )
    .sort((a, b) => a.detail.enregistre_le.localeCompare(b.detail.enregistre_le));
  for (const { commande_id, montant, detail } of enVigueur) {
    (resultat[commande_id] ??= []).push({
      id: detail.id,
      part: null,
      moyen: detail.moyens_paiement?.libelle ?? "",
      montant,
      recu: detail.montant_recu,
      rendu: detail.rendu,
      par: detail.utilisateurs?.prenom ?? null,
      le: detail.enregistre_le,
    });
  }
  for (const [commandeId, paiements] of Object.entries(resultat)) {
    const soldee = soldees.has(commandeId);
    if (soldee && paiements.length === 1) continue;
    paiements.forEach((paiement, rang) => {
      paiement.part = soldee && rang === paiements.length - 1 ? "solde" : "acompte";
    });
  }
  for (const ligne of [...remboursements].sort((a, b) => a.le.localeCompare(b.le))) {
    (resultat[ligne.commande_id] ??= []).push({
      id: ligne.id,
      part: "remboursement",
      moyen: ligne.moyens_paiement?.libelle ?? "",
      montant: ligne.montant,
      recu: null,
      rendu: null,
      par: ligne.utilisateurs?.prenom ?? null,
      le: ligne.le,
    });
  }
  return resultat;
}

/** Au-delà, l'adresse de la requête deviendrait trop longue. */
const COMMANDES_PAR_LECTURE = 100;

/**
 * Comment chaque commande a été payée (R9.20). Lu avec les droits du compte ouvert, côté
 * serveur comme navigateur : un appareil appairé n'obtient rien. Null si la lecture échoue.
 */
export async function lirePaiements(
  supabase: SupabaseClient,
  commandes: { id: string; statutPaiement: string | undefined }[],
): Promise<Record<string, PaiementCommande[]> | null> {
  const payees = commandes.filter(({ statutPaiement }) => statutPaiement !== "non_payee");
  const soldees = new Set(
    payees
      .filter(({ statutPaiement }) => statutPaiement !== "partiellement_payee")
      .map((c) => c.id),
  );
  const paquets: string[][] = [];
  for (let debut = 0; debut < payees.length; debut += COMMANDES_PAR_LECTURE) {
    paquets.push(payees.slice(debut, debut + COMMANDES_PAR_LECTURE).map((c) => c.id));
  }
  const lectures = await Promise.all(
    paquets.map((ids) =>
      Promise.all([
        supabase
          .from("paiements_commandes")
          .select(
            "commande_id, montant, encaissements(id, montant_recu, rendu, annule_encaissement_id, enregistre_le, moyens_paiement(libelle), utilisateurs(prenom))",
          )
          .in("commande_id", ids),
        supabase
          .from("remboursements")
          .select("id, commande_id, montant, le, moyens_paiement(libelle), utilisateurs(prenom)")
          .in("commande_id", ids),
      ]),
    ),
  );
  if (lectures.some(([encaisses, rembourses]) => encaisses.error || rembourses.error)) return null;
  return paiementsParCommande(
    lectures.flatMap(([encaisses]) => (encaisses.data ?? []) as unknown as EncaissementLu[]),
    lectures.flatMap(([, rembourses]) => (rembourses.data ?? []) as unknown as RemboursementLu[]),
    soldees,
  );
}

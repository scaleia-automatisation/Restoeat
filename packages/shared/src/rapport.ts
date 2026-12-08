import { formaterMontant, type Devise } from "./argent";

/**
 * Chiffre du jour envoyé aux responsables (B16b, R9.17) par e-mail ou WhatsApp.
 * Texte simple : lisible dans un message WhatsApp comme dans un e-mail.
 */
export interface ChiffreDuJour {
  restaurant: string;
  jour: string;
  devise: Devise;
  total: number;
  commandes: number;
  impayees: number;
  moyens: { libelle: string; total: number }[];
  sessions: {
    caisse: string;
    employe: string;
    total: number;
    ecart: number | null;
    fermee: boolean;
  }[];
  /** Une seule caisse plutôt que la caisse globale. */
  caisse?: string;
}

function montant(valeur: number, devise: Devise): string {
  return formaterMontant(valeur, devise).replace(/[\u00a0\u202f]/g, " ");
}

function dateLisible(jour: string): string {
  const [annee, mois, date] = jour.split("-");
  return annee && mois && date ? `${date}/${mois}/${annee}` : jour;
}

export function texteChiffreDuJour(c: ChiffreDuJour): string {
  const sessions = c.caisse ? c.sessions.filter((s) => s.caisse === c.caisse) : c.sessions;
  const total = c.caisse ? sessions.reduce((somme, s) => somme + s.total, 0) : c.total;
  const lignes = [
    `${c.restaurant} - ${c.caisse ? `caisse « ${c.caisse} »` : "caisse globale"} du ${dateLisible(c.jour)}`,
    "",
    `Chiffre d'affaires encaissé : ${montant(total, c.devise)}`,
  ];
  if (!c.caisse) {
    lignes.push(
      `Commandes : ${c.commandes}${c.impayees > 0 ? ` (dont ${c.impayees} non payée(s))` : ""}`,
    );
    if (c.moyens.length > 0) {
      lignes.push("", "Par moyen de paiement :");
      for (const m of c.moyens) lignes.push(`- ${m.libelle} : ${montant(m.total, c.devise)}`);
    }
  }
  if (sessions.length > 0) {
    lignes.push("", "Par caisse :");
    for (const s of sessions) {
      const ecart =
        s.ecart === null
          ? "pas encore clôturée"
          : s.ecart === 0
            ? "aucun écart"
            : `écart ${s.ecart > 0 ? "+" : "-"}${montant(Math.abs(s.ecart), c.devise)}`;
      lignes.push(`- ${s.caisse} (${s.employe}) : ${montant(s.total, c.devise)}, ${ecart}`);
    }
  }
  return lignes.join("\n");
}

/** Lien qui ouvre WhatsApp avec le message déjà écrit (l'envoi reste à confirmer dans WhatsApp). */
export function lienWhatsapp(numero: string, texte: string): string {
  return `https://wa.me/${numero.replace(/\D/g, "")}?text=${encodeURIComponent(texte)}`;
}

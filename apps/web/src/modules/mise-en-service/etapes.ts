/** Les dix étapes de la mise en service guidée (R21), dans l'ordre. */
export const ETAPES_MISE_EN_SERVICE = [
  {
    code: "restaurant",
    titre: "Créer le restaurant",
    texte: "Nom, pays, ville, monnaie et fuseau horaire.",
    lien: "parametres",
    passable: false,
  },
  {
    code: "formule",
    titre: "Choisir la formule",
    texte: "Essentiel ou Premium : 7 jours d'essai gratuit, puis paiement au mois.",
    lien: "abonnement",
    passable: true,
  },
  {
    code: "produits",
    titre: "Ajouter les produits",
    texte: "Catégories, produits, prix et photos.",
    lien: "catalogue",
    passable: true,
  },
  {
    code: "horaires",
    titre: "Régler les horaires",
    texte: "Jours et heures d'ouverture par mode de commande.",
    lien: "horaires",
    passable: true,
  },
  {
    code: "paiements",
    titre: "Choisir les moyens de paiement",
    texte: "Espèces, Orange Money, Wave, carte…",
    lien: "parametres",
    passable: true,
  },
  {
    code: "imprimantes",
    titre: "Brancher les imprimantes",
    texte: "Tickets cuisine, tickets clients et étiquettes.",
    lien: "imprimantes",
    passable: true,
  },
  {
    code: "ecrans",
    titre: "Installer les écrans",
    texte: "Écrans de cuisine, de comptoir ou public.",
    lien: "ecrans",
    passable: true,
  },
  {
    code: "fonctionnalites",
    titre: "Activer les fonctionnalités",
    texte: "Vitrine sur la marketplace, commandes à emporter, livraison.",
    lien: "marketplace",
    passable: true,
  },
  {
    code: "commande_test",
    titre: "Passer une commande de test",
    texte: "Elle passe en cuisine et à l'impression, sans compter dans les chiffres.",
    lien: null,
    passable: true,
  },
  {
    code: "mise_en_service",
    titre: "Mettre en service",
    texte: "Les commandes de test sont annulées : place aux vraies.",
    lien: null,
    passable: false,
  },
] as const;

export type CodeEtape = (typeof ETAPES_MISE_EN_SERVICE)[number]["code"];

export interface EtatMiseEnService {
  terminee_le: string | null;
  passees: string[];
  faites: Record<CodeEtape, boolean>;
}

/** Nombre d'étapes faites ou passées. */
export function avancement(etat: EtatMiseEnService): number {
  return ETAPES_MISE_EN_SERVICE.filter(
    (etape) => etat.faites[etape.code] || etat.passees.includes(etape.code),
  ).length;
}

import type { Permission } from "@restoeat/shared";

/** Une entrée du menu de l'espace restaurant. */
export interface EntreeNavigation {
  /** Segment d'adresse : /app/<restaurant>/<segment>. */
  segment: string;
  libelle: string;
  /** Permission nécessaire pour voir l'entrée. */
  permission: Permission;
  /** Bloc de construction qui livre le module ; null quand le module est disponible. */
  blocAVenir: string | null;
  groupe: "service" | "carte" | "equipe" | "gestion";
}

/** Menu complet de l'espace restaurant, dans l'ordre d'affichage. */
export const NAVIGATION_RESTAURANT: readonly EntreeNavigation[] = [
  {
    segment: "tableau-de-bord",
    libelle: "Tableau de bord",
    permission: "tableau_de_bord.voir",
    blocAVenir: null,
    groupe: "service",
  },
  {
    segment: "nouvelle-commande",
    libelle: "Nouvelle commande",
    permission: "commandes.creer",
    blocAVenir: null,
    groupe: "service",
  },
  {
    segment: "commandes",
    libelle: "Commandes",
    permission: "commandes.creer",
    blocAVenir: null,
    groupe: "service",
  },
  {
    segment: "caisse",
    libelle: "Caisse",
    permission: "encaissements.enregistrer",
    blocAVenir: null,
    groupe: "service",
  },
  {
    segment: "cuisine",
    libelle: "ECRANS",
    permission: "preparation.valider",
    blocAVenir: null,
    groupe: "service",
  },
  {
    segment: "ruptures",
    libelle: "Ruptures",
    permission: "catalogue.rupture",
    blocAVenir: null,
    groupe: "service",
  },
  {
    segment: "catalogue",
    libelle: "Catalogue",
    permission: "catalogue.modifier",
    blocAVenir: null,
    groupe: "carte",
  },
  {
    segment: "horaires",
    libelle: "Horaires",
    permission: "horaires.modifier",
    blocAVenir: null,
    groupe: "carte",
  },
  {
    segment: "tables",
    libelle: "Tables et chevalets",
    permission: "parametres.modifier",
    blocAVenir: null,
    groupe: "carte",
  },
  {
    segment: "temps-preparation",
    libelle: "Temps de préparation",
    permission: "parametres.modifier",
    blocAVenir: null,
    groupe: "carte",
  },
  {
    segment: "marketplace",
    libelle: "Marketplace",
    permission: "parametres.modifier",
    blocAVenir: null,
    groupe: "carte",
  },
  {
    segment: "equipe",
    libelle: "Équipe",
    permission: "employes.gerer",
    blocAVenir: null,
    groupe: "equipe",
  },
  {
    segment: "ecrans",
    libelle: "Réglages des écrans",
    permission: "materiel.gerer",
    blocAVenir: null,
    groupe: "equipe",
  },
  {
    segment: "imprimantes",
    libelle: "Imprimantes",
    permission: "materiel.gerer",
    blocAVenir: null,
    groupe: "equipe",
  },
  {
    segment: "responsables",
    libelle: "Responsables",
    permission: "parametres.modifier",
    blocAVenir: null,
    groupe: "gestion",
  },
  {
    segment: "commandes/historique",
    libelle: "Historique",
    permission: "commandes.creer",
    blocAVenir: null,
    groupe: "gestion",
  },
  {
    segment: "clients",
    libelle: "Clients",
    permission: "clients.gerer",
    blocAVenir: null,
    groupe: "gestion",
  },
  {
    segment: "statistiques",
    libelle: "Statistiques",
    permission: "statistiques.voir",
    blocAVenir: null,
    groupe: "gestion",
  },
  {
    segment: "mise-en-service",
    libelle: "Mise en service",
    permission: "parametres.modifier",
    blocAVenir: null,
    groupe: "gestion",
  },
  {
    segment: "organisation",
    libelle: "Organisation",
    permission: "abonnement.gerer",
    blocAVenir: null,
    groupe: "gestion",
  },
  {
    segment: "abonnement",
    libelle: "Abonnement",
    permission: "abonnement.gerer",
    blocAVenir: null,
    groupe: "gestion",
  },
  {
    segment: "parametres",
    libelle: "Paramètres",
    permission: "parametres.modifier",
    blocAVenir: null,
    groupe: "gestion",
  },
];

export const LIBELLES_GROUPES: Record<EntreeNavigation["groupe"], string> = {
  service: "Service",
  carte: "Carte et accueil",
  equipe: "Équipe et matériel",
  gestion: "Gestion",
};

/** Entrées que l'utilisateur a le droit de voir. */
export function entreesVisibles(permissions: Iterable<string>): EntreeNavigation[] {
  const accordees = new Set(permissions);
  return NAVIGATION_RESTAURANT.filter((entree) => accordees.has(entree.permission));
}

/** Page d'arrivée dans un restaurant : la première entrée disponible, sinon la première visible. */
export function premiereEntree(permissions: Iterable<string>): EntreeNavigation | null {
  const visibles = entreesVisibles(permissions);
  return visibles.find((entree) => entree.blocAVenir === null) ?? visibles[0] ?? null;
}

export function entreeParSegment(segment: string): EntreeNavigation | undefined {
  return NAVIGATION_RESTAURANT.find((entree) => entree.segment === segment);
}

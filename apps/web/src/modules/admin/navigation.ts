import type { GroupeMenu } from "@/components/navigation/menu-lateral";

/** Menu de l'administration. Les modules livrés plus tard sont marqués « Bientôt ». */
export const MENU_ADMIN: GroupeMenu[] = [
  {
    libelle: "Plateforme",
    liens: [
      { href: "/admin", libelle: "Tableau de bord", exact: true },
      { href: "/admin/restaurants", libelle: "Restaurants" },
      { href: "/admin/organisations", libelle: "Organisations" },
      { href: "/admin/utilisateurs", libelle: "Utilisateurs" },
      { href: "/admin/abonnements", libelle: "Abonnements", bientot: true },
    ],
  },
  {
    libelle: "Marketplace",
    liens: [
      { href: "/admin/marketplace", libelle: "Catégories et mises en avant", bientot: true },
      { href: "/admin/statistiques", libelle: "Statistiques", bientot: true },
    ],
  },
  {
    libelle: "Contrôle",
    liens: [
      { href: "/admin/journal", libelle: "Journal d'activité" },
      { href: "/admin/parametres", libelle: "Paramètres" },
    ],
  },
];

/** Bloc de construction des pages pas encore livrées. */
export const PAGES_ADMIN_A_VENIR: Record<string, { libelle: string; bloc: string }> = {
  abonnements: { libelle: "Abonnements", bloc: "B4" },
  marketplace: { libelle: "Catégories et mises en avant", bloc: "B17" },
  statistiques: { libelle: "Statistiques", bloc: "B21" },
};

import type { Metadata } from "next";
import Link from "next/link";
import { Carte } from "@/components/ui";
import { statistiquesPlateforme } from "@/modules/admin/requetes";

export const metadata: Metadata = { title: "Administration" };

export default async function PageAdmin() {
  const stats = await statistiquesPlateforme();
  const tuiles = [
    { libelle: "Restaurants", valeur: stats.restaurants, lien: "/admin/restaurants" },
    { libelle: "Actifs", valeur: stats.actifs, lien: "/admin/restaurants?statut=actif" },
    {
      libelle: "Paiement en retard",
      valeur: stats.paiement_en_retard,
      lien: "/admin/restaurants?statut=paiement_en_retard",
    },
    { libelle: "Suspendus", valeur: stats.suspendus, lien: "/admin/restaurants?statut=suspendu" },
    { libelle: "Nouveaux (30 jours)", valeur: stats.nouveaux_30_jours, lien: "/admin/restaurants" },
    { libelle: "Organisations", valeur: stats.organisations, lien: "/admin/organisations" },
    { libelle: "Utilisateurs", valeur: stats.utilisateurs, lien: "/admin/utilisateurs" },
    {
      libelle: "Accès support en cours",
      valeur: stats.acces_support_en_cours,
      lien: "/admin/journal?action=support",
    },
  ];
  return (
    <>
      <h1 className="text-2xl font-bold">Tableau de bord</h1>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {tuiles.map((tuile) => (
          <li key={tuile.libelle}>
            <Link href={tuile.lien} className="block">
              <Carte className="transition hover:border-marque">
                <p className="text-sm text-texte-doux">{tuile.libelle}</p>
                <p className="mt-1 text-3xl font-bold tabular-nums">{tuile.valeur}</p>
              </Carte>
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-sm text-texte-doux">
        Le chiffre d&apos;affaires des abonnements apparaîtra ici avec le bloc B4.
      </p>
    </>
  );
}

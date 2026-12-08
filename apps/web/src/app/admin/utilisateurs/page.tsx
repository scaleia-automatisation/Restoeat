import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Cellule, EnTete, Tableau } from "@/components/ui";
import { formaterDateHeure } from "@/lib/dates";
import { Filtres } from "@/modules/admin/composants/filtres";
import { listeUtilisateurs, UTILISATEURS_PAR_PAGE } from "@/modules/admin/requetes";

export const metadata: Metadata = { title: "Utilisateurs" };

const LIBELLES_ROLES: Record<string, string> = {
  super_admin: "Super Admin",
  support_plateforme: "Support",
  proprietaire_organisation: "Propriétaire",
  gestionnaire_organisation: "Gestionnaire",
};

const LIBELLES_TYPES = { personnel: "Restaurant", client: "Client", appareil: "Appareil" } as const;

export default async function PageUtilisateursAdmin({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const { q = "", page: pageTexte } = await searchParams;
  const page = Math.max(Number.parseInt(pageTexte ?? "1", 10) || 1, 1);
  const utilisateurs = await listeUtilisateurs(q, page);
  const total = utilisateurs[0]?.total ?? 0;
  const pages = Math.max(Math.ceil(total / UTILISATEURS_PAR_PAGE), 1);
  const lienPage = (numero: number) =>
    `/admin/utilisateurs?${new URLSearchParams({ ...(q ? { q } : {}), page: String(numero) })}`;

  return (
    <>
      <h1 className="text-2xl font-bold">Utilisateurs</h1>
      <Filtres recherche={q} libelleRecherche="E-mail, nom ou identifiant" />
      {utilisateurs.length === 0 ? (
        <p className="text-texte-doux">Aucun utilisateur ne correspond.</p>
      ) : (
        <>
          <Tableau>
            <thead>
              <tr>
                <EnTete>Utilisateur</EnTete>
                <EnTete>Type</EnTete>
                <EnTete>Rôles</EnTete>
                <EnTete>Restaurants</EnTete>
                <EnTete>Inscrit le</EnTete>
              </tr>
            </thead>
            <tbody>
              {utilisateurs.map((utilisateur) => (
                <tr key={utilisateur.id}>
                  <Cellule>
                    <p className="font-medium">
                      {[utilisateur.prenom, utilisateur.nom].filter(Boolean).join(" ") || "—"}
                    </p>
                    <p className="text-xs text-texte-doux">
                      {utilisateur.email ?? utilisateur.identifiant}
                    </p>
                  </Cellule>
                  <Cellule>{LIBELLES_TYPES[utilisateur.type]}</Cellule>
                  <Cellule>
                    <div className="flex flex-wrap gap-1">
                      {utilisateur.roles.map((role) => (
                        <Badge key={role} ton={role === "super_admin" ? "premium" : "neutre"}>
                          {LIBELLES_ROLES[role] ?? role}
                        </Badge>
                      ))}
                    </div>
                  </Cellule>
                  <Cellule className="tabular-nums">{utilisateur.nombre_restaurants}</Cellule>
                  <Cellule className="whitespace-nowrap">
                    {formaterDateHeure(utilisateur.cree_le)}
                  </Cellule>
                </tr>
              ))}
            </tbody>
          </Tableau>
          <nav aria-label="Pages" className="flex items-center gap-4 text-sm">
            <span className="text-texte-doux">
              {total} utilisateur{total > 1 ? "s" : ""} · page {page} sur {pages}
            </span>
            {page > 1 ? (
              <Link href={lienPage(page - 1)} className="text-marque hover:underline">
                Précédente
              </Link>
            ) : null}
            {page < pages ? (
              <Link href={lienPage(page + 1)} className="text-marque hover:underline">
                Suivante
              </Link>
            ) : null}
          </nav>
        </>
      )}
    </>
  );
}

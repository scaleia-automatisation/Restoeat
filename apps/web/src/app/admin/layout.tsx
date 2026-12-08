import { redirect } from "next/navigation";
import { MenuLateral } from "@/components/navigation/menu-lateral";
import { estSuperAdmin, exigerUtilisateur } from "@/lib/auth/utilisateur";
import { BarreCompte } from "@/modules/auth/composants/barre-compte";
import { MENU_ADMIN } from "@/modules/admin/navigation";

/**
 * Espace Super Admin : rôle super_admin ET double authentification validée (aal2).
 * La base de données applique la même règle (prive.est_super_admin) : ce contrôle n'est qu'une première barrière.
 */
export default async function MiseEnPageAdmin({ children }: { children: React.ReactNode }) {
  const utilisateur = await exigerUtilisateur("/admin");
  if (!estSuperAdmin(utilisateur)) redirect("/compte");
  if (!utilisateur.doubleAuthentificationActive) {
    redirect("/compte/securite?obligatoire=1&suivant=/admin");
  }
  return (
    <>
      <BarreCompte utilisateur={utilisateur} />
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row lg:gap-8">
        <aside className="flex flex-col gap-4 lg:w-60 lg:shrink-0">
          <p className="px-3 font-semibold">Administration</p>
          <MenuLateral libelle="Menu d'administration" groupes={MENU_ADMIN} />
        </aside>
        <main className="flex min-w-0 flex-1 flex-col gap-6">{children}</main>
      </div>
    </>
  );
}

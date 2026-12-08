import { redirect } from "next/navigation";
import { estSuperAdmin, exigerUtilisateur } from "@/lib/auth/utilisateur";
import { BarreCompte } from "@/modules/auth/composants/barre-compte";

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
      <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6">{children}</main>
    </>
  );
}

import { exigerUtilisateur } from "@/lib/auth/utilisateur";
import { BarreCompte } from "@/modules/auth/composants/barre-compte";

export default async function MiseEnPageCompte({ children }: { children: React.ReactNode }) {
  const utilisateur = await exigerUtilisateur("/compte");
  return (
    <>
      <BarreCompte utilisateur={utilisateur} />
      <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">{children}</main>
    </>
  );
}

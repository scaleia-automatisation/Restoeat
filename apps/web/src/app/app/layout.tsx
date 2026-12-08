import { exigerUtilisateur } from "@/lib/auth/utilisateur";
import { BarreCompte } from "@/modules/auth/composants/barre-compte";

export default async function MiseEnPageApplication({ children }: { children: React.ReactNode }) {
  const utilisateur = await exigerUtilisateur("/app");
  return (
    <>
      <BarreCompte utilisateur={utilisateur} />
      {children}
    </>
  );
}

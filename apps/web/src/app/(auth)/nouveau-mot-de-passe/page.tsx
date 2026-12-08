import type { Metadata } from "next";
import Link from "next/link";
import { Alerte } from "@/components/ui";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";
import { FormulaireNouveauMotDePasse } from "@/modules/auth/composants/formulaire-nouveau-mot-de-passe";

export const metadata: Metadata = { title: "Nouveau mot de passe" };

export default async function PageNouveauMotDePasse({
  searchParams,
}: {
  searchParams: Promise<{ suivant?: string }>;
}) {
  const [utilisateur, { suivant }] = await Promise.all([obtenirUtilisateur(), searchParams]);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">Nouveau mot de passe</h1>
      {utilisateur ? (
        <FormulaireNouveauMotDePasse suivant={suivant} />
      ) : (
        <>
          <Alerte ton="danger">
            Ce lien n&apos;est plus valide. Refaites une demande de réinitialisation.
          </Alerte>
          <Link
            href="/mot-de-passe-oublie"
            className="text-center font-medium text-marque hover:underline"
          >
            Mot de passe oublié
          </Link>
        </>
      )}
    </div>
  );
}

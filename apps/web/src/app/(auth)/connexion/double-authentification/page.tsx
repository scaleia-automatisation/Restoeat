import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cheminRedirectionSur } from "@restoeat/shared";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";
import { FormulaireCodeDoubleAuthentification } from "@/modules/auth/composants/formulaire-code";

export const metadata: Metadata = { title: "Double authentification" };

export default async function PageDoubleAuthentification({
  searchParams,
}: {
  searchParams: Promise<{ suivant?: string }>;
}) {
  const { suivant } = await searchParams;
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) redirect("/connexion");
  const destination = cheminRedirectionSur(suivant, "/compte");
  if (!utilisateur.doubleAuthentificationActive || utilisateur.niveau === "aal2")
    redirect(destination);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Double authentification</h1>
        <p className="mt-1 text-texte-doux">
          Saisissez le code affiché par votre application d&apos;authentification.
        </p>
      </div>
      <FormulaireCodeDoubleAuthentification suivant={destination} />
    </div>
  );
}

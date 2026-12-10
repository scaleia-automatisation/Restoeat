import type { Metadata } from "next";
import Link from "next/link";
import { Alerte } from "@/components/ui";
import { FormulaireMotDePasseOublie } from "@/modules/auth/composants/formulaire-mot-de-passe-oublie";

export const metadata: Metadata = { title: "Mot de passe oublié" };

export default async function PageMotDePasseOublie({
  searchParams,
}: {
  searchParams: Promise<{ message?: string }>;
}) {
  const { message } = await searchParams;
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Mot de passe oublié</h1>
        <p className="mt-1 text-texte-doux">
          Recevez un lien par e-mail pour choisir un nouveau mot de passe.
        </p>
      </div>
      {message === "compte-cree" ? (
        <Alerte ton="succes">
          Votre compte est créé et votre adresse confirmée. Recevez un lien pour choisir votre mot
          de passe.
        </Alerte>
      ) : null}
      <FormulaireMotDePasseOublie />
      <p className="text-center text-sm">
        <Link href="/connexion" className="font-medium text-marque hover:underline">
          Retour à la connexion
        </Link>
      </p>
    </div>
  );
}

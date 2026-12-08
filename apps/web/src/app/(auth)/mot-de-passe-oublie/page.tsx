import type { Metadata } from "next";
import Link from "next/link";
import { FormulaireMotDePasseOublie } from "@/modules/auth/composants/formulaire-mot-de-passe-oublie";

export const metadata: Metadata = { title: "Mot de passe oublié" };

export default function PageMotDePasseOublie() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Mot de passe oublié</h1>
        <p className="mt-1 text-texte-doux">
          Recevez un lien par e-mail pour choisir un nouveau mot de passe.
        </p>
      </div>
      <FormulaireMotDePasseOublie />
      <p className="text-center text-sm">
        <Link href="/connexion" className="font-medium text-marque hover:underline">
          Retour à la connexion
        </Link>
      </p>
    </div>
  );
}

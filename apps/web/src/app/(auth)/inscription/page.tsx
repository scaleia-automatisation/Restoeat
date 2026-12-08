import type { Metadata } from "next";
import Link from "next/link";
import { FormulaireInscription } from "@/modules/auth/composants/formulaire-inscription";

export const metadata: Metadata = { title: "Créer un compte" };

export default function PageInscription() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Créer un compte</h1>
        <p className="mt-1 text-texte-doux">
          Votre compte personnel, pour gérer votre restaurant ensuite.
        </p>
      </div>
      <FormulaireInscription />
      <p className="text-center text-sm text-texte-doux">
        Déjà un compte ?{" "}
        <Link href="/connexion" className="font-medium text-marque hover:underline">
          Se connecter
        </Link>
      </p>
    </div>
  );
}

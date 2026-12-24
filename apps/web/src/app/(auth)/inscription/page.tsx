import type { Metadata } from "next";
import Link from "next/link";
import { cheminRedirectionSur } from "@restoeat/shared";
import { Alerte } from "@/components/ui";
import { FormulaireInscription } from "@/modules/auth/composants/formulaire-inscription";

export const metadata: Metadata = { title: "Créer un compte" };

export default async function PageInscription({
  searchParams,
}: {
  searchParams: Promise<{ suivant?: string; message?: string }>;
}) {
  const { suivant, message } = await searchParams;
  const destination = cheminRedirectionSur(suivant, "/");
  const restaurateur = destination === "/app" || destination.startsWith("/app/");
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Créer un compte</h1>
        <p className="mt-1 text-texte-doux">
          {restaurateur
            ? "Votre compte personnel, pour inscrire et gérer votre restaurant ensuite."
            : "Commandez plus vite et retrouvez toutes vos commandes dans « Mes commandes »."}
        </p>
      </div>
      {message === "demande-expiree" ? (
        <Alerte ton="danger">Cette demande a expiré. Recommencez l&apos;inscription.</Alerte>
      ) : null}
      <FormulaireInscription suivant={destination === "/" ? undefined : destination} />
      <p className="text-center text-sm text-texte-doux">
        Déjà un compte ?{" "}
        <Link
          href={
            destination === "/"
              ? "/connexion"
              : `/connexion?suivant=${encodeURIComponent(destination)}`
          }
          className="font-medium text-marque hover:underline"
        >
          Se connecter
        </Link>
      </p>
      <p className="text-center text-sm text-texte-doux">
        Une question avant d&apos;inscrire votre restaurant ?{" "}
        <Link href="/contact?objet=restaurant" className="font-medium text-marque hover:underline">
          Écrivez à notre équipe
        </Link>
      </p>
    </div>
  );
}

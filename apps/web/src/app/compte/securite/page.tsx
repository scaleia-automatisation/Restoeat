import type { Metadata } from "next";
import Link from "next/link";
import { cheminRedirectionSur } from "@restoeat/shared";
import { Alerte, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { estSuperAdmin, exigerUtilisateur } from "@/lib/auth/utilisateur";
import { ActivationDoubleAuthentification } from "@/modules/auth/composants/activation-double-authentification";

export const metadata: Metadata = { title: "Double authentification" };

export default async function PageSecurite({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; obligatoire?: string; suivant?: string }>;
}) {
  const utilisateur = await exigerUtilisateur("/compte/securite");
  const { message, obligatoire, suivant } = await searchParams;

  return (
    <>
      <div>
        <Link href="/compte" className="text-sm font-medium text-marque hover:underline">
          ← Mon compte
        </Link>
        <h1 className="mt-2 text-2xl font-bold">Double authentification</h1>
      </div>
      {message === "activee" ? (
        <Alerte ton="succes">La double authentification est activée.</Alerte>
      ) : null}
      {obligatoire && estSuperAdmin(utilisateur) && !utilisateur.doubleAuthentificationActive ? (
        <Alerte ton="danger">
          L&apos;espace d&apos;administration exige la double authentification. Activez-la pour
          continuer.
        </Alerte>
      ) : null}
      <Carte>
        <TitreCarte>Application d&apos;authentification</TitreCarte>
        <DescriptionCarte>
          À chaque connexion, Eatresto vous demandera un code à 6 chiffres affiché par votre
          téléphone.
        </DescriptionCarte>
        <div className="mt-4">
          {utilisateur.doubleAuthentificationActive ? (
            <Alerte ton="succes">Active sur ce compte.</Alerte>
          ) : (
            <ActivationDoubleAuthentification
              suivant={suivant ? cheminRedirectionSur(suivant, "/compte/securite") : undefined}
            />
          )}
        </div>
      </Carte>
    </>
  );
}

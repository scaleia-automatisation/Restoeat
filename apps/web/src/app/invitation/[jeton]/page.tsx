import type { Metadata } from "next";
import Link from "next/link";
import { Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";
import { accepterInvitationParJeton } from "@/modules/equipe/actions";
import { BoutonAccepterInvitation } from "@/modules/equipe/composants/accepter-invitation";

export const metadata: Metadata = { title: "Invitation", robots: { index: false } };

/** Lien d'invitation transmis par un restaurant (e-mail, WhatsApp, SMS). */
export default async function PageInvitation({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params;
  const utilisateur = await obtenirUtilisateur();
  const ici = `/invitation/${encodeURIComponent(jeton)}`;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-4 py-10">
      <h1 className="text-2xl font-bold">Invitation à rejoindre une équipe</h1>
      {utilisateur ? (
        <Carte className="flex flex-col gap-4">
          <div>
            <TitreCarte>Connecté en tant que {utilisateur.email}</TitreCarte>
            <DescriptionCarte>
              L&apos;invitation fonctionne uniquement avec l&apos;adresse e-mail à laquelle elle a
              été envoyée.
            </DescriptionCarte>
          </div>
          <BoutonAccepterInvitation action={accepterInvitationParJeton.bind(null, jeton)} />
        </Carte>
      ) : (
        <Carte className="flex flex-col gap-4">
          <DescriptionCarte>
            Connectez-vous avec l&apos;adresse e-mail qui a reçu l&apos;invitation. Si vous
            n&apos;avez pas encore de compte, créez-le avec cette adresse : l&apos;invitation vous
            attendra dans votre espace.
          </DescriptionCarte>
          <div className="flex flex-wrap gap-3">
            <Link
              href={`/connexion?suivant=${encodeURIComponent(ici)}`}
              className="inline-flex h-11 items-center rounded-xl bg-marque px-4 text-sm font-semibold text-sur-marque"
            >
              Se connecter
            </Link>
            <Link
              href={`/inscription?suivant=${encodeURIComponent(ici)}`}
              className="inline-flex h-11 items-center rounded-xl border border-bordure px-4 text-sm font-semibold"
            >
              Créer un compte
            </Link>
          </div>
        </Carte>
      )}
    </main>
  );
}

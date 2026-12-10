import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { cheminRedirectionSur } from "@restoeat/shared";
import { Alerte } from "@/components/ui";
import { accueilApresConnexion, obtenirUtilisateur } from "@/lib/auth/utilisateur";
import { FormulaireConnexion } from "@/modules/auth/composants/formulaire-connexion";

export const metadata: Metadata = { title: "Connexion" };

const messages: Record<string, { ton: "info" | "succes" | "danger"; texte: string }> = {
  deconnecte: { ton: "info", texte: "Vous êtes déconnecté." },
  "deconnecte-partout": { ton: "info", texte: "Vous êtes déconnecté de tous vos appareils." },
  "compte-supprime": {
    ton: "succes",
    texte: "Votre compte est supprimé. Vos coordonnées ont été effacées.",
  },
  "lien-invalide": {
    ton: "danger",
    texte: "Ce lien n'est plus valide. Il a peut-être déjà servi ou expiré.",
  },
  "compte-confirme": {
    ton: "succes",
    texte: "Adresse e-mail confirmée. Vous pouvez vous connecter.",
  },
};

export default async function PageConnexion({
  searchParams,
}: {
  searchParams: Promise<{ suivant?: string; message?: string }>;
}) {
  const { suivant, message } = await searchParams;
  const utilisateur = await obtenirUtilisateur();
  if (
    utilisateur &&
    (!utilisateur.doubleAuthentificationActive || utilisateur.doubleAuthentificationValidee)
  ) {
    redirect(cheminRedirectionSur(suivant, accueilApresConnexion(utilisateur)));
  }
  const info = message ? messages[message] : undefined;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Connexion</h1>
        <p className="mt-1 text-texte-doux">Accédez à votre espace Eatresto.</p>
      </div>
      {info ? <Alerte ton={info.ton}>{info.texte}</Alerte> : null}
      <FormulaireConnexion
        suivant={suivant ? cheminRedirectionSur(suivant, "/compte") : undefined}
      />
      <p className="text-center text-sm text-texte-doux">
        Pas encore de compte ?{" "}
        <Link
          href={
            suivant
              ? `/inscription?suivant=${encodeURIComponent(cheminRedirectionSur(suivant, "/"))}`
              : "/inscription"
          }
          className="font-medium text-marque hover:underline"
        >
          Créer un compte
        </Link>
      </p>
    </div>
  );
}

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cheminRedirectionSur } from "@restoeat/shared";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { FormulaireChoixMotDePasse } from "@/modules/auth/composants/formulaire-choix-mot-de-passe";

export const metadata: Metadata = { title: "Choisis ton mot de passe" };

export default async function PageChoixMotDePasse({
  searchParams,
}: {
  searchParams: Promise<{ suivant?: string }>;
}) {
  const { suivant } = await searchParams;
  const destination = cheminRedirectionSur(suivant, "/");
  const supabase = await creerClientServeur();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect(`/connexion?suivant=${encodeURIComponent(destination)}`);
  // Page réservée aux comptes qui viennent d'être créés par code : sinon, rien à choisir ici.
  if (data.user.app_metadata?.mot_de_passe_a_choisir !== true) redirect(destination);

  const prenom =
    typeof data.user.user_metadata?.prenom === "string" ? data.user.user_metadata.prenom : "";
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Choisis ton mot de passe</h1>
        <p className="mt-1 text-texte-doux">
          {prenom ? `Bienvenue ${prenom} ! ` : "Bienvenue ! "}Ton adresse est confirmée. Choisis le
          mot de passe qui te servira à te connecter.
        </p>
      </div>
      <FormulaireChoixMotDePasse suivant={destination} />
    </div>
  );
}

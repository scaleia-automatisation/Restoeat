import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cheminRedirectionSur } from "@restoeat/shared";
import { Alerte } from "@/components/ui";
import { DUREE_CODE_MINUTES, masquerEmail } from "@/lib/auth/double-authentification";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";
import { creerClientServeur } from "@/lib/supabase/serveur";
import { changerDeCompte } from "@/modules/auth/actions";
import { FormulaireCodeDoubleAuthentification } from "@/modules/auth/composants/formulaire-code";

export const metadata: Metadata = { title: "Double authentification" };

export default async function PageDoubleAuthentification({
  searchParams,
}: {
  searchParams: Promise<{ suivant?: string; envoi?: string }>;
}) {
  const { suivant, envoi } = await searchParams;
  const utilisateur = await obtenirUtilisateur();
  if (!utilisateur) redirect("/connexion");
  const destination = cheminRedirectionSur(suivant, "/compte");
  if (!utilisateur.doubleAuthentificationActive || utilisateur.doubleAuthentificationValidee)
    redirect(destination);

  const supabase = await creerClientServeur();
  const { data: codeEnCours } = await supabase.rpc("code_double_authentification_en_cours");
  const adresse = utilisateur.email ? masquerEmail(utilisateur.email) : "votre adresse e-mail";

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Double authentification</h1>
        <p className="mt-1 text-texte-doux">
          {codeEnCours ? (
            <>
              Saisissez le code à 6 chiffres envoyé à <strong>{adresse}</strong>. Il est valable{" "}
              {DUREE_CODE_MINUTES} minutes.
            </>
          ) : (
            <>
              Pour terminer la connexion, recevez un code à 6 chiffres à <strong>{adresse}</strong>.
            </>
          )}
        </p>
      </div>
      {envoi === "echec" && !codeEnCours ? (
        <Alerte ton="danger">
          Le code n&apos;a pas pu être envoyé par e-mail. Cliquez sur « Recevoir un code par e-mail
          » pour réessayer ; si cela continue, prévenez le support Eatresto.
        </Alerte>
      ) : null}
      <FormulaireCodeDoubleAuthentification
        suivant={destination}
        codeEnCours={codeEnCours === true}
      />
      <p className="text-sm text-texte-doux">
        Pensez à regarder dans les courriers indésirables si l&apos;e-mail n&apos;arrive pas.
      </p>
      <form action={changerDeCompte} className="border-t border-bordure pt-4 text-center text-sm">
        <input type="hidden" name="suivant" value={destination} />
        <button type="submit" className="font-medium text-marque hover:underline">
          Se connecter avec un autre compte
        </button>
      </form>
    </div>
  );
}

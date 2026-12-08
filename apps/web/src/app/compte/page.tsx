import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { Alerte, Badge, Bouton, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { exigerUtilisateur } from "@/lib/auth/utilisateur";
import { seDeconnecterPartout } from "@/modules/auth/actions";
import { FormulaireChangementMotDePasse } from "@/modules/auth/composants/formulaire-changement-mot-de-passe";
import { FormulaireProfil } from "@/modules/auth/composants/formulaire-profil";

export const metadata: Metadata = { title: "Mon compte" };

export default async function PageCompte({
  searchParams,
}: {
  searchParams: Promise<{ message?: string }>;
}) {
  const utilisateur = await exigerUtilisateur("/compte");
  const { message } = await searchParams;

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">Mon compte</h1>
        <p className="mt-1 text-texte-doux">{utilisateur.email}</p>
      </div>
      {message === "mot-de-passe-modifie" ? (
        <Alerte ton="succes">Votre mot de passe a été modifié.</Alerte>
      ) : null}

      <Alerte ton="info">
        La création de votre restaurant arrive à la prochaine étape de construction de Restoeat.
      </Alerte>

      <Carte>
        <TitreCarte>Profil</TitreCarte>
        <div className="mt-4">
          <FormulaireProfil
            initial={{
              prenom: utilisateur.prenom,
              nom: utilisateur.nom,
              telephone: utilisateur.telephone ?? "",
            }}
          />
        </div>
      </Carte>

      <Carte>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <TitreCarte>Double authentification</TitreCarte>
            <DescriptionCarte>
              Un code temporaire sur votre téléphone, en plus du mot de passe.
            </DescriptionCarte>
          </div>
          {utilisateur.doubleAuthentificationActive ? (
            <Badge ton="succes">Active</Badge>
          ) : (
            <Badge>Inactive</Badge>
          )}
        </div>
        <Link
          href="/compte/securite"
          className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-marque hover:underline"
        >
          <ShieldCheck className="size-4" aria-hidden />
          Gérer la double authentification
        </Link>
      </Carte>

      <Carte>
        <TitreCarte>Mot de passe</TitreCarte>
        <div className="mt-4">
          <FormulaireChangementMotDePasse />
        </div>
      </Carte>

      <Carte>
        <TitreCarte>Sessions</TitreCarte>
        <DescriptionCarte>
          Déconnecte ce compte sur tous les appareils (ordinateurs, tablettes, téléphones).
        </DescriptionCarte>
        <form action={seDeconnecterPartout} className="mt-4">
          <Bouton type="submit" variante="danger">
            Déconnecter tous les appareils
          </Bouton>
        </form>
      </Carte>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { Alerte, Badge, Bouton, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { exigerUtilisateur } from "@/lib/auth/utilisateur";
import { seDeconnecterPartout } from "@/modules/auth/actions";
import { FormulaireChangementMotDePasse } from "@/modules/auth/composants/formulaire-changement-mot-de-passe";
import { FormulaireProfil } from "@/modules/auth/composants/formulaire-profil";
import { definirMonCodePin } from "@/modules/equipe/actions";
import { FormulaireCodePin } from "@/modules/equipe/composants/formulaire-code-pin";
import { mesCodesPin } from "@/modules/equipe/requetes";

export const metadata: Metadata = { title: "Mon compte" };

export default async function PageCompte({
  searchParams,
}: {
  searchParams: Promise<{ message?: string }>;
}) {
  const utilisateur = await exigerUtilisateur("/compte");
  const [{ message }, codesPin] = await Promise.all([searchParams, mesCodesPin()]);

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">Mon compte</h1>
        <p className="mt-1 text-texte-doux">{utilisateur.email}</p>
      </div>
      {message === "mot-de-passe-modifie" ? (
        <Alerte ton="succes">Votre mot de passe a été modifié.</Alerte>
      ) : null}

      <Carte>
        <TitreCarte>Mes commandes</TitreCarte>
        <DescriptionCarte>
          Retrouvez vos commandes passées sur la marketplace ou depuis une table.
        </DescriptionCarte>
        <Link
          href="/compte/commandes"
          className="mt-3 inline-block text-sm font-medium text-marque hover:underline"
        >
          Voir mes commandes
        </Link>
      </Carte>

      <Carte>
        <TitreCarte>Mes données</TitreCarte>
        <DescriptionCarte>
          Télécharger vos données, faire une demande ou supprimer votre compte.
        </DescriptionCarte>
        <Link
          href="/compte/donnees"
          className="mt-3 inline-block text-sm font-medium text-marque hover:underline"
        >
          Gérer mes données
        </Link>
      </Carte>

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

      {codesPin.length > 0 ? (
        <Carte>
          <TitreCarte>Code PIN</TitreCarte>
          <DescriptionCarte>
            Sert à changer rapidement d&apos;utilisateur sur une tablette partagée du restaurant. Ne
            le communiquez à personne.
          </DescriptionCarte>
          <div className="mt-4 flex flex-col gap-4">
            {codesPin.map((code) => (
              <FormulaireCodePin
                key={code.restaurantId}
                action={definirMonCodePin.bind(null, code.restaurantId)}
                restaurantNom={code.restaurantNom}
                defini={code.pinDefini}
              />
            ))}
          </div>
        </Carte>
      ) : null}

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

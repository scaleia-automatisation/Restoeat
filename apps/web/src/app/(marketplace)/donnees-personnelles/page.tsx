import type { Metadata } from "next";
import Link from "next/link";
import { Carte } from "@/components/ui";
import { obtenirUtilisateur } from "@/lib/auth/utilisateur";
import { FormulaireDemandeRgpd } from "@/modules/legal/composants/formulaires";
import { PageLegale } from "@/modules/legal/composants/page-legale";
import { adresseDonnees, informationsLegales } from "@/modules/legal/requetes";

export const metadata: Metadata = { title: "Mes données personnelles" };

export default async function PageDonneesPersonnelles() {
  const [utilisateur, infos] = await Promise.all([obtenirUtilisateur(), informationsLegales()]);
  const adresse = adresseDonnees(infos);
  return (
    <PageLegale titre="Exercer mes droits sur mes données">
      <p>
        Vous pouvez demander l&apos;accès à vos données, leur correction, leur effacement, vous
        opposer à leur utilisation ou les récupérer. Nous répondons dans un délai d&apos;un mois.
      </p>
      {utilisateur ? (
        <p>
          Vous êtes connecté : vous pouvez aussi télécharger vos données ou supprimer votre compte
          vous-même depuis <Link href="/compte/donnees">Mon compte › Mes données</Link>.
        </p>
      ) : (
        <p>
          Vous avez un compte ?{" "}
          <Link href="/connexion?suivant=/compte/donnees">Connectez-vous</Link> pour télécharger vos
          données ou supprimer votre compte immédiatement.
        </p>
      )}
      <p>
        Si vous avez commandé auprès d&apos;un restaurant, ses coordonnées figurent sur votre ticket
        : il est responsable du fichier de ses clients et peut aussi répondre directement.
      </p>
      <Carte>
        <FormulaireDemandeRgpd connecte={Boolean(utilisateur)} />
      </Carte>
      {adresse ? (
        <p className="text-sm text-texte-doux">
          Vous pouvez aussi écrire à <a href={`mailto:${adresse}`}>{adresse}</a>.
        </p>
      ) : null}
    </PageLegale>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { LIBELLES_DEMANDE_RGPD, VERSION_CGU, type TypeDemandeRgpd } from "@restoeat/shared";
import { Badge, Bouton, Carte, DescriptionCarte, TitreCarte } from "@/components/ui";
import { exigerUtilisateur } from "@/lib/auth/utilisateur";
import { formaterDateHeure } from "@/lib/dates";
import { accepterCgu } from "@/modules/legal/actions";
import {
  FormulaireDemandeRgpd,
  FormulaireSuppressionCompte,
} from "@/modules/legal/composants/formulaires";
import { dateVersion } from "@/modules/legal/composants/page-legale";
import { demandesRgpd, maVersionCgu } from "@/modules/legal/requetes";

export const metadata: Metadata = { title: "Mes données" };

const STATUTS = {
  recue: "Reçue",
  en_cours: "En cours",
  traitee: "Traitée",
  refusee: "Refusée",
} as const;

export default async function PageMesDonnees() {
  const utilisateur = await exigerUtilisateur("/compte/donnees");
  const [versionCgu, demandes] = await Promise.all([maVersionCgu(utilisateur.id), demandesRgpd()]);
  const miennes = demandes.filter((d) => d.email === utilisateur.email);

  return (
    <>
      <div>
        <Link href="/compte" className="text-sm text-marque hover:underline">
          ← Mon compte
        </Link>
        <h1 className="mt-2 text-2xl font-bold">Mes données</h1>
      </div>

      <Carte>
        <TitreCarte>Conditions d&apos;utilisation</TitreCarte>
        {versionCgu === VERSION_CGU ? (
          <DescriptionCarte>
            Vous avez accepté la version de {dateVersion()} des{" "}
            <Link href="/cgu" className="text-marque hover:underline">
              conditions d&apos;utilisation
            </Link>{" "}
            et de la{" "}
            <Link href="/confidentialite" className="text-marque hover:underline">
              politique de confidentialité
            </Link>
            .
          </DescriptionCarte>
        ) : (
          <div className="mt-2 flex flex-col gap-3">
            <DescriptionCarte>
              Les{" "}
              <Link href="/cgu" className="text-marque hover:underline">
                conditions d&apos;utilisation
              </Link>{" "}
              et la{" "}
              <Link href="/confidentialite" className="text-marque hover:underline">
                politique de confidentialité
              </Link>{" "}
              ont été mises à jour ({dateVersion()}).
            </DescriptionCarte>
            <form action={accepterCgu}>
              <Bouton type="submit" taille="petite">
                J&apos;accepte les nouvelles conditions
              </Bouton>
            </form>
          </div>
        )}
      </Carte>

      <Carte>
        <TitreCarte>Télécharger mes données</TitreCarte>
        <DescriptionCarte>
          Un fichier JSON avec votre profil, vos restaurants, vos commandes en ligne, vos fiches
          clients et vos demandes.
        </DescriptionCarte>
        <a
          href="/compte/donnees/export"
          className="mt-3 inline-block text-sm font-medium text-marque hover:underline"
        >
          Télécharger mes données
        </a>
      </Carte>

      <Carte>
        <TitreCarte>Faire une demande</TitreCarte>
        <DescriptionCarte>
          Correction, opposition ou toute question sur vos données.
        </DescriptionCarte>
        <div className="mt-4">
          <FormulaireDemandeRgpd connecte />
        </div>
        {miennes.length > 0 ? (
          <ul className="mt-6 flex flex-col gap-3" aria-label="Mes demandes">
            {miennes.map((demande) => (
              <li key={demande.id} className="rounded-xl border border-bordure p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong>{LIBELLES_DEMANDE_RGPD[demande.type as TypeDemandeRgpd]}</strong>
                  <Badge>{STATUTS[demande.statut]}</Badge>
                </div>
                <p className="text-texte-doux">{formaterDateHeure(demande.creeLe)}</p>
                {demande.reponse ? <p className="mt-1">Réponse : {demande.reponse}</p> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </Carte>

      <Carte>
        <TitreCarte>Supprimer mon compte</TitreCarte>
        <DescriptionCarte>
          Votre nom et vos coordonnées sont effacés de votre profil, de vos commandes et des
          fichiers clients des restaurants, et vous ne pourrez plus vous connecter. Les montants des
          commandes restent dans la comptabilité des restaurants, sans votre nom. Si vous êtes
          propriétaire d&apos;un restaurant, résiliez d&apos;abord son abonnement.
        </DescriptionCarte>
        <div className="mt-4">
          <FormulaireSuppressionCompte />
        </div>
      </Carte>
    </>
  );
}
